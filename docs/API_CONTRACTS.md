# TrailBlazer V1 — API contracts
Status: approved architecture and endpoint plan; detailed schemas below are implementation guidance. No endpoints have been implemented or tested.

## Architecture and contracts
Use Next.js route handlers (proposed stack), authenticated server-side service layer, typed Zod request/response schemas, PostgreSQL transaction RPCs and RLS. Do not expose service role secrets or allow direct client writes to protected financial/route/member records. Reuse pure TypeScript split and settlement algorithms in production and demo; production transaction enforces canonical inputs and invariants. Demo implements the same service interfaces in sessionStorage, no production writes. No separate Express server. Use `/api/v1` namespace; below `/trips/:id` is relative to it. IDs UUID, timestamps ISO 8601 with offsets, calendar dates YYYY-MM-DD, monetary values integer minor units (safe integer validated at boundaries or decimal-string serialization for larger values), currency ISO code, route order internal BIGINT not client supplied. Actor from authenticated session, not body. Every endpoint validates membership and trip/status constraints, cross-trip FKs. Return `{data: ...}` or `{error: {code, message, fieldErrors?, details?}}`; HTTP 400 malformed input, 401 no auth, 403 forbidden, 404 missing/inaccessible, 409 stale revision/idempotency conflict, 422 business validation, 429 rate limit, 500 sanitized internal error. Browser mutation origin/CSRF checks with cookie sessions. All reads private/no shared caching unless specifically safe (public FX cache). Never leak emails or invite token hashes. Idempotency keys scoped to actor/action/trip, payload hash and saved result atomically with mutation; same key different payload -> conflict. Use stable ordering and pagination for logs/expenses. Realtime events invalidate/refetch authoritative data; no duplicate local financial calculations as source of truth.

### Endpoint inventory
| Method + path | Contract / actor |
|---|---|
| GET/PATCH /profile | self: display name, username, preferredCurrency; unique case-insensitive username |
| GET /users?username=... | authenticated, rate limited; public-safe profile fields only |
| GET /trips | self memberships, role/status, totals and pagination |
| POST /trips | name, dates, timezone, origin/destination, baseCurrency, optional budgetMinor; atomic admin + initial stops/segment |
| GET /trips/:id | authorized metadata + member role + routeVersion |
| PATCH /trips/:id | admin settings; base currency locked after first recorded expense |
| GET /trips/:id/overview | authorized dashboard, today's itinerary, balances and canonical aggregates |
| POST /trips/:id/invites | authorized link or target user, expiry; QR renders same URL, no extra API |
| GET /invitations | current user's pending targeted invites |
| POST /invitations/:id/accept or /join | accept targeted ID or token; atomic membership, accepted/effective join dates, idempotent |
| POST /invitations/:id/decline | target user only |
| POST /trips/:id/invites/:inviteId/revoke | admin, or inviter if policy permits |
| GET /trips/:id/members | roster and participation |
| PATCH /trips/:id/members/:memberId | admin timestamps only, preserve history and splits |
| GET /trips/:id/itinerary | stops, segments, activities, planned cost summaries, routeVersion |
| POST /trips/:id/stops | location, arrival/departure, notes, neighbor IDs, expectedRouteVersion |
| PATCH /trips/:id/stops/:stopId | nonstructural fields + expectedVersion |
| DELETE /trips/:id/stops/:stopId | archive with expectedRouteVersion, reconcile segments |
| POST /trips/:id/route/reorder | stopId, before/after adjacent IDs, expectedRouteVersion; lock + reconcile |
| PATCH /trips/:id/segments/:segmentId | travel mode/notes, expectedVersion and routeVersion; prevent stale edit after archive |
| POST /trips/:id/activities | stopId, title, timestamps/notes |
| PATCH/DELETE /trips/:id/activities/:activityId | versioned edit/archive, never cascade ledger deletion |
| GET/POST /trips/:id/planned-costs | list/create estimate, optional plan target and planned participants |
| PATCH/DELETE /trips/:id/planned-costs/:costId | explicit status, versioned change/cancel, preserve actual links |
| GET /trips/:id/expenses | date/category/member/link filter, cursor pagination |
| GET /trips/:id/expense-eligibility?occurredAt=... | eligible participants, reason for exclusion; explicit fixed-cost/admin policy |
| POST /trips/:id/expenses/preview | validate split and return canonical shares, no write |
| POST /trips/:id/expenses | canonical expense and shares atomically; eligibility recalculated on commit; explicit override; idempotency |
| PATCH/DELETE /trips/:id/expenses/:expenseId | creator/admin, version, atomic share replacement or void; locked after close |
| GET /trips/:id/balances | canonical paid, share, confirmed outgoing/incoming, net |
| GET /trips/:id/analytics | group/personal, all approved analyses; amounts in base currency, explicit filter scope |
| GET /trips/:id/settlement/preview | exact or greedy transfers, source snapshot/fingerprint, no write |
| POST /trips/:id/start | admin planning -> ongoing |
| POST /trips/:id/close | admin with expected preview fingerprint; freeze ledger and create settlement records atomically; stale preview -> 409 |
| GET /trips/:id/settlements | actionable transfers and status |
| POST /trips/:id/settlements/:transferId/mark-paid | debtor only; pending -> marked_paid; idempotent |
| POST /trips/:id/settlements/:transferId/confirm | recipient only; marked_paid -> confirmed, update completion if all confirmed |
| POST /trips/:id/settlements/:transferId/reject | recipient only; marked_paid -> pending; no ledger movement |
| GET/POST /trips/:id/polls | list/create active member, options |
| PUT /trips/:id/polls/:pollId/vote | one active member vote, update until closed |
| POST /trips/:id/polls/:pollId/close | creator or admin (proposed policy) |
| GET /trips/:id/activity | append-only log with cursor |
| GET /balances | self across trips; converted with labelled snapshot or grouped original currencies |
| GET /fx/rates?base=INR&quote=USD | cached reference rate, source, publication date, fetch timestamp, stale status; provider failure fallback |

Auth callbacks handled by Supabase/Next; no custom password endpoint. QR encodes actual join link; Google Maps link is external URL; local demo has no production API. Mutations transactionally append activity log; avoid exposing raw tokens in log. Poll vote privacy: aggregated results in UI; member vote choices not exposed unless explicitly approved. Preview responses do not reserve state. Use closure lock protocol shared by financial and relevant membership mutations. Exact solver <=10 nonzero balances, greedy beyond; verify transfer conservation. Use a single transaction (DB function or transactional server DB connection) to validate fingerprint and persist closure results; multiple independent Supabase REST calls are not a transaction. For TS computation outside transaction, DB rechecks exact canonical snapshot before commit and transfer invariants; trusted server computes algorithm, never accepts arbitrary client transfers.


## Typed payload rules and examples

Phase 3 itinerary reads return `timezone`, `canEdit`, `routeVersion`, `revision`, and the active `stops`, `segments`, and `activities`. Planned-cost summaries will be added in Phase 4. Itinerary mutations carry an `idempotencyKey`, including DELETE requests with a JSON body. Stop archive requires both `expectedVersion` and `expectedRouteVersion`. Successful writes return `{id, routeVersion, revision}`. On a conflict, `details` includes the current route and itinerary revisions when visible. `GET /trips/:id/itinerary/events` uses an authenticated server-side Supabase subscription and sends invalidation signals without trip data. `GET /trips/:id/activity?before=<eventId>` returns a scoped itinerary change feed with `items` and `nextCursor`.
Use shared Zod schemas and inferred TypeScript types in `src/contracts`. Use strict object validation; never accept actor IDs from client as authority. Use ISO currency codes and nonnegative safe integers at transport boundaries; reject values or aggregates outside safe range (or explicitly implement lossless decimal-string transport throughout). Do not mix representations silently. Keep money integer in DB and arithmetic. For exact split, participant IDs must be unique, shares sum to amount; equal split stable member ID order. For every edit send expectedVersion. For structural edits send expectedRouteVersion. Return current revision on conflict; never auto-overwrite. All writes return canonical updated records or revision and resource IDs; refresh affected queries. GET collection responses `{data:{items:[],nextCursor:null}}`; detail `{data:{...}}`. Pagination cursor opaque, stable timestamp/id order. Use server-side default bounded page size (e.g. 50).

### Create trip
`POST /api/v1/trips` body: `{name, origin, destination, startDate, endDate, timezone, baseCurrency, budgetMinor?, idempotencyKey}`. Origin/destination names required, start <= end, timezone IANA, currency in approved list, budget null or nonnegative. Return 201 `{data:{id, status:"planning", routeVersion, memberId}}`. One transaction for trip, admin, stops and initial segment.

### Route insertion and reordering
POST stops: `{locationName, arrivalAt?, departureAt?, notes?, afterStopId, beforeStopId, expectedRouteVersion, idempotencyKey}`. Null at boundary; adjacent active neighbors must be verified. Reorder: `{stopId, afterStopId, beforeStopId, expectedRouteVersion, idempotencyKey}`; determine neighbors after removing moving stop. DELETE stop uses explicit revision (JSON body or documented query/header consistently). Return canonical route revision and changed IDs; lock trip first; archive obsolete segments, preserve existing links. Segment PATCH `{mode, notes?, expectedVersion, expectedRouteVersion}`. New segment mode null until selected. Validate times and warn about schedule conflicts.

### Expenses
POST preview/create use same financial payload (preview requires no mutation key):
```json
{"title":"Group dinner","amountMinor":120000,"category":"food","nature":"variable","payerMemberId":"<uuid>","occurredAt":"2026-12-07T14:30:00+05:30","plannedCostId":null,"split":{"type":"equal","participantIds":["<member-uuid-1>","<member-uuid-2>","<member-uuid-3>"]},"idempotencyKey":"<uuid>"}
```
Exact split uses `split:{type:"exact",shares:[{memberId,amountMinor}]}`. Optional `adminOverride` and `overrideReason` must be authorized and logged. Preview returns `{data:{currency,amountMinor,splits:[{memberId,shareMinor}],eligibilityFingerprint}}`. Include preview eligibility fingerprint on create when used; server rechecks membership and explicit selection and rejects changed assumptions for review. Actual save returns 201 `{data:{id,currency,amountMinor,splits,version}}`. Edit supplies expectedVersion; preserve historical splits for nonfinancial edits, revalidate explicit financial edits. Void with revision; no hard deletes. Planned cost create includes `{title,category,nature,estimateMinor,stopId?,segmentId?,activityId?,expectedShares?,idempotencyKey}`; at most one target. Status open/completed/cancelled explicit; linked actual remains even when cancelled. Expense actuals never use estimates.

### Analytics and closure
GET analytics `scope=group|personal`; return `{data:{currency,asOf,summary,categoryBreakdown,dailyExpenditure,cumulativeExpenditure,memberBreakdown,plannedCostComparison,personalSummary}}` with integer minor units; summary includes budget, estimate, actual, remaining, average (display only), outstanding. Personal scope uses authenticated member. Include dates, IDs and labels for drilldown; no future actuals; pre-trip dates explicit; no budget represented by null. Net = paid - allocated share + confirmed outgoing - confirmed incoming. All reports use consistent snapshot. FX converted display is separate and never changes ledger. Preview returns `{data:{currency,financialSnapshot,algorithm,transfers:[{fromMemberId,toMemberId,amountMinor}],openPlannedCostCount}}`. Close body `{expectedFinancialSnapshot,idempotencyKey}`; trusted server computes transfers, verifies snapshot atomically under lock, freezes ledger, records transfers once; zero outstanding -> completed. Never accept client-computed transfer plan as authority. mark-paid/confirm/reject body includes mutation key and expected state/version; reject may include reason. Confirmed records immutable, no partial payments or gateway.

### Invites, polls and profile
POST invite `{kind:"link"|"targeted",targetUserId?,expiresAt?,idempotencyKey}`; return ID and link only as authorized; raw high entropy link token only on creation; persist hash. Join `{token,idempotencyKey}`; generic token reusable until expiry/revoke, targeted only accepted by recipient. Decline target only; no private trip details exposed to strangers. PATCH member `{joinedAt,leftAt,expectedVersion}` admin only; accepted_at distinct. PATCH profile `{displayName?,username?,preferredCurrency?}`; case-insensitive uniqueness. GET users returns only `{id,username,displayName,avatarUrl}`. Poll create `{question,options:[{label}],idempotencyKey}` with >=2 distinct options. Vote `{optionId,idempotencyKey}` active member while open; response aggregates vote counts and user's choice. Close creator/admin. Log actor/action/entity/time, no secrets.

### FX, error handling and testing
GET FX returns `{data:{base,quote,rate,asOf,fetchedAt,provider,stale}}`; rate decimal string, reference data only. Fetch Frankfurter v2 server-side, cache 24h, last available labelled fallback, original currency if none. Same report snapshot. INR/USD/etc supported list in PRODUCT_SPEC. On error return e.g. `{"error":{"code":"VERSION_CONFLICT","message":"This record has changed.","details":{"currentVersion":5}}}` with 409. Use fieldErrors for invalid inputs; do not expose raw SQL. For session auth use Supabase SSR cookies and server verification; validate Origin on browser mutations; no service role in browser. Apply least-privilege grants, RLS and protected RPCs; avoid bypass paths. Run contract tests for 401/403/404/409/422, invalid splits, duplicate retries, cross-trip IDs, stale route/expense/closure, no-write previews, settlement state transitions, anonymous demo zero production writes, and two real accounts. Record exact implemented contracts alongside code and report deviations for owner approval.
