# TrailBlazer V1 — database and user flow

7 December 2026 | Companion to PRODUCT_SPEC.md

**Status:** Detailed design proposal, not executed migrations or tested code. Approved product requirements remain authoritative in the product specification. Logical schema and user flows approved; PRODUCT_SPEC.md, UI_SPEC.md and API_CONTRACTS.md supersede older proposed design labels.

## 1. Data model conventions

PostgreSQL/Supabase recommended. UUID primary keys unless stated otherwise; `timestamptz` for instants; trip IANA timezone for interpreting local calendar dates; integer `bigint` for money in ISO 4217 currency minor units; use lossless serialization at boundaries and integer/decimal math rather than binary floating point. `created_at`, `updated_at` on mutable rows and `version int default 1` on editable records unless otherwise stated. Foreign keys are restrictive for financial history. Use `archived_at` or `voided_at` rather than destructive deletes where history matters. All trip-scoped child references must use composite foreign keys `(trip_id, id)` where feasible or equivalent transactional checks; add unique parent keys to support these. No user-provided trip or member identifier establishes permission. Database Auth holds email and password/OAuth identity; never duplicate credentials.

## 2. Tables and fields (logical schema)

| Table | Fields beyond common conventions | Constraints and meaning |
|---|---|---|
| `profiles` | `id` PK/FK auth.users, `username`, `display_name`, `avatar_url`, `preferred_currency` | Case-insensitive unique username; restrict format and length; public search via narrow authenticated endpoint only, never expose email or full profile. |
| `trips` | `id`, `created_by` FK profile, `name`, `start_date`, `end_date`, `timezone`, `base_currency`, `budget_minor` nullable, `status`, `route_version`, `closed_at`, `completed_at` | Dates ordered; budget nonnegative; status planning/ongoing/settlement_pending/completed. Base currency immutable once ledger has entries (also prohibit change while monetary estimates exist unless explicitly reset). Admin represented by membership, not duplicated admin_id. Origin and destination derived from first/last active stop. |
| `trip_members` | `id`, `trip_id`, `user_id`, `role`, `accepted_at`, `joined_at`, `left_at` nullable | Unique trip/user; one admin minimum (V1 one admin, transfer not in scope); `accepted_at` is account access time; effective participation can differ, admin-editable. left_at > joined_at. Never hard delete once referenced. |
| `trip_invites` | `id`, `trip_id`, `created_by_member_id`, `target_user_id` nullable, `token_hash` nullable, `kind`, `expires_at`, `revoked_at`, `accepted_at` nullable | Generic link/QR reusable until expiry/revoke, targeted username invite bound to target and single acceptance. High-entropy hashed token; do not expose tokens in logs. Membership insert idempotent; no unauthenticated trip disclosure. |
| `trip_stops` | `id`, `trip_id`, `location_name`, `order_index`, `arrival_at`, `departure_at`, `notes`, `archived_at` | Active order unique, positive spaced integers; partial unique index or nullable archived positions with deferrable unique constraint (choose latter: set order_index NULL when archived; active rows require non-null). Arrival/departure optional while drafting, enforce departure >= arrival. Duration derived. |
| `travel_segments` | `id`, `trip_id`, `from_stop_id`, `to_stop_id`, `mode` nullable, `notes`, `archived_at` | Active pair unique, no self-edge; only consecutive active stops form active directed segments. New adjacency mode unset; unchanged edge preserved; obsolete edge archived. |
| `activities` | `id`, `trip_id`, `stop_id`, `title`, `starts_at`, `ends_at`, `notes`, `archived_at` | Optional time; validate end >= start; flag outside stop interval. |
| `planned_costs` | `id`, `trip_id`, `stop_id` nullable, `segment_id` nullable, `activity_id` nullable, `title`, `category`, `nature`, `estimate_minor`, `status` (open/completed/cancelled), `archived_at` | At most one parent link (none = general estimate); all references same trip; nonnegative estimate. Retain original estimate on completion. Actual paid derived from expenses, not independently stored. |
| `planned_cost_splits` | `trip_id`, `planned_cost_id`, `member_id`, `estimated_share_minor` | PK(cost,member); optional set of exact expected shares (equal split materialized when entered). If provided, total equals estimate; if absent, no personal estimate. No liability created. |
| `expenses` | `id`, `trip_id`, `created_by_member_id`, `payer_member_id`, `planned_cost_id` nullable, `title`, `category`, `nature`, `amount_minor`, `occurred_at`, `split_type`, `eligibility_override_reason` nullable, `voided_at` | Positive amount, payer is trip member (not necessarily participant), categories stay/food/transport/activities/shopping/other; fixed/variable; equal/exact. Only paid expenses live here. Date eligibility uses occurred_at not created_at; manual explicit admin override logged. |
| `expense_splits` | `trip_id`, `expense_id`, `member_id`, `share_minor` | PK(expense,member), nonnegative, sum exactly equals expense amount; verify in same transaction as expense. Stable member order for equal rounding. No auto-recomputation when membership changes. |
| `settlements` | `id`, `trip_id`, `from_member_id`, `to_member_id`, `amount_minor`, `status`, `algorithm`, `marked_paid_at`, `confirmed_at` | Positive, distinct parties; generated atomically on close from final net balances; pending/marked_paid/confirmed. Recipient can reject marked-paid back to pending with log. No partial transfer in V1; no gateway. Confirmed immutable. No duplicate generation. |
| `polls` | `id`, `trip_id`, `created_by_member_id`, `question`, `status`, `closed_at` | Open/closed; active members vote; creator/admin closes; result does not auto-mutate itinerary. |
| `poll_options` | `id`, `trip_id`, `poll_id`, `label`, `position` | At least two options, unique per poll; no edits after voting starts (create new poll instead). |
| `poll_votes` | `trip_id`, `poll_id`, `option_id`, `member_id`, `voted_at` | PK(poll,member), option belongs to poll and trip; one vote per member, allow change while open. |
| `activity_logs` | `id`, `trip_id`, `actor_member_id`, `action`, `entity_type`, `entity_id`, `summary`, `metadata`, `created_at` | Append only, written in mutation transaction; exclude invite secrets, private account data, credentials. System actions explicitly attributed. |
| `exchange_rates` | `from_currency`, `to_currency`, `rate` exact NUMERIC, `as_of`, `provider`, `fetched_at` | Positive rate; unique pair/source/time; cached read-only display conversions. Provider Frankfurter v2. No fake rates. |
| `mutation_requests` | `actor_user_id`, `request_id`, `trip_id`, `operation`, `payload_hash`, `result_ref`, `created_at` | PK(actor,request_id); deduplicate retries atomically; reject reuse for different payload/operation. |

Do not create separate stored balance or analytics tables in V1. Derive these from canonical ledger. Demo-only data isolation is discussed below. Do not add photo/map/payment/OCR/agent tables in V1.

## 3. Relationships

- auth.users 1:1 profiles; profiles M:N trips through trip_members.
- trips 1:N stops, segments, members, invites, planned_costs, expenses, polls, settlements and activity_logs.
- stops 1:N activities; segments connect two stops in the same trip.
- stop OR segment OR activity (or none) 1:N planned_costs; planned_cost 1:N actual expenses; an expense may have no planned_cost link.
- expenses M:N trip_members through expense_splits; one payer separate from shares.
- polls 1:N options and 1:N votes; each member may choose one option.
- settlements link two members of the same trip.

No cascade that can delete expense history. Archive route items and preserve linked actuals. An archived/cancelled plan with paid expenses remains visible in historical reports. Do not sum parent and child rollups twice. Each expense has at most one planned cost link; a phase can aggregate its children's costs and unlinked expenses remain general.

## 4. Core services and transaction boundaries

Typed application services / PostgreSQL RPCs with authorization and schema validation:

- `createTrip`: trip, admin membership, first/last stops and initial segment, one transaction. A trip's origin/destination derive from route ends; retain at least two active stops after creation (allow same place with distinct stop IDs for round trip).
- `createInvite`, `revokeInvite`, `acceptInvite`, `searchUsers`: enforce role, expiry, intended recipient and idempotency. While planning, membership effective start defaults to trip start in trip timezone (or actual intended participation); after trip begins default actual join time. Record accepted_at independently. Member must be accepted before access.
- `setParticipation`: admin-only, audit old/new timestamp; past expense split rows untouched. Inactive member read/settlement access survives. No new financial/route mutation by inactive member.
- `addStop`, `removeStop`, `reorderStops`: lock trip row, verify route revision and active neighbors, midpoint using spaced integers, transactional rebalance if no gap, reconcile segments, increment route revision and log. `editStop`/`editSegment` check record version and relevant parent still active; all route writes coordinate with trip lock. UI can offer arrows plus drag-and-drop if feasible.
- `createPlannedCost`, `updatePlannedCost`, `setCostStatus`: write estimate and optional planned shares atomically; no impact on actual ledger. Preserve history and actuals if cancelled.
- `createExpense`, `editExpense`, `voidExpense`: lock trip row and validate editable status, membership, payer and date eligibility; edit own record or admin; verify version; insert/replace split rows in one transaction; preserve selected splits when editing unrelated fields; recalc only explicit financial edits. Verify exact total before commit, request idempotency and activity log. Fixed costs permit explicit upfront participants with admin override for out-of-window members. No direct browser writes to protected ledger tables.
- `getTripSummary`, `getAnalytics`, `getPersonalSummary`, `getEligibleMembers`, `getSettlementPreview`: deterministic read-only service; aggregate consistently in one database snapshot or one endpoint; financial values canonical in base currency. Date filters operate on expense occurrence date in trip timezone. Currency conversion only presentation.
- `closeTrip`: admin lock same trip row used by ledger mutations, reject stale status, freeze ledger, generate final transfers exactly once, close polls, set settlement_pending or completed if all net balances zero. Warn about open estimates without falsely marking them paid. Preview before close; no reopening in V1 unless separately approved.
- `markSettlementPaid`: only debtor, pending -> marked_paid. `confirmSettlement`: only creditor, marked_paid -> confirmed; lock trip, enforce idempotency, update completed when no unconfirmed transfers remain. `rejectSettlement`: creditor returns to pending with reason. External payment not verified by app. Confirmations do not alter expense records.
- `createPoll`, `vote`, `closePoll`: check membership/status, vote unique by member, log significant actions.

Concurrency: optimistic `WHERE version = expected_version` with affected-row check for edits; stale edit returns conflict and latest data. Row locks and database transactions protect structural and financial invariants. All trip-scoped mutation paths must follow same lock order (trip first, child rows next); prevents close/write race. Real-time subscribe to authorized trip changes (e.g. append-only activity_log invalidation), then refetch canonical aggregate. Manual refresh/reconnect fallback. Avoid unfiltered raw DELETE events and never trust realtime events as source of financial truth.

## 5. Financial formulas and settlement optimization

`actual = SUM(nonvoid expense.amount_minor)`; `planned = SUM(active noncancelled estimates)` (cancelled historical estimates remain separately inspectable); `budget_remaining = budget - actual`. `paid_i = SUM(expenses where payer=i)`; `share_i = SUM(splits for i on nonvoid expenses)`; `net_i = paid_i - share_i + confirmed_outgoing_i - confirmed_incoming_i`. Positive means owed money; negative means owes. All net balances sum to zero. Confirmed settlement transfer is never expense. Keep planned cost completion explicit. Distinguish not recorded from actual zero. Pre-trip/post-trip recorded expenses in date-based charts, clearly labelled.

**Approved algorithm behavior and threshold:** <=10 nonzero balances -> exact minimum transfers; >10 -> greedy. Count nonzero balances, not group size. Exact solution can search for maximum disjoint zero-sum subsets using bitmask memoization and pruning: pick first remaining member, enumerate only zero-sum subsets containing it, maximize 1 + solve(remaining minus subset), cache results; stop if achieving floor(remaining count / 2), prune branches unable to beat current optimum. Then settle each partition using deterministic greedy matching. Proof: each connected component in a valid transfer graph must sum to zero; a connected group of k members needs at least k-1 edges; maximizing independent zero-sum groups minimizes total edges. Greedy within minimal partition achieves at most k-1. Exact count = n - maximum group count. No heuristic cutoff presented as exact. Large-group greedy match largest debt/credit with stable tie-break, at most n-1 transfers. Test zero balances, cycles, single member, exact rounding, greedy counterexample, exhaustive cross-check for small n, determinism and sum preservation. Monetary math deterministic, never LLM.

## 6. Authorization, constraints and indexes

RLS on every exposed table. Member read permissions via membership helper that avoids recursive policies; inactive members retain authorized read and settlement participation only. Admin or record creator as permitted by product spec; status checked server-side. Prevent direct client mutation of finance, logs, membership and settlement records; restricted RPCs validate auth.uid and role, fixed search_path and explicit grants; service role secret never browser-visible. Username search returns only id, username, display_name, avatar. Rate-limit invitations/search. No public profiles' email, invite tokens or private trip data. Validate all cross-trip references. Index `(trip_id, order_index)`, `(trip_id, occurred_at)`, `(trip_id, planned_cost_id)`, `(trip_id,user_id)`, `(user_id,trip_id)`, `(trip_id,created_at)` logs, member and expense foreign keys, poll votes. Use schema migrations, seed fixture, RLS tests. All actual money and split shares must reconcile before close; do not rely only on client checks.

## 7. Page map and complete user flows

Public `/` landing, `/login`, `/join/[token]`, `/demo` isolated demo. Account `/onboarding`, `/trips`, `/trips/new`, `/invitations`, `/profile`, `/balances`. Trip `/trips/[id]/overview`, `/itinerary`, `/expenses`, `/members`, `/analytics`, `/settlement`, `/polls`, `/activity`, `/settings`.

1. Sign in via Google -> first-time username + preferred currency -> My Trips. Existing user skips onboarding. Deep link invite resumes after sign-in/onboarding. Onboarding does not expose email.
2. Create trip -> name, origin/destination, dates, timezone (default browser, editable), base currency (default account), optional budget -> save -> dashboard. Initial route has origin and destination. Add intermediate stops and modes, times and optional activities. Cost estimates editable during plan. Save each stop and plan item independently; users can return later.
3. Invite via share link / QR (same URL) / username search -> targeted invite in recipient inbox. Accept -> record accepted_at/effective participation -> shared trip. Admin updates join/leave; former members retain read and settlement. No guests or multiple participation intervals in real trips.
4. Plan itinerary -> ordered stop cards with segments in between; edit notes/times, add activities, add estimated costs, reorder with accessible arrows. New edges need mode; route conflicts show reload/retry rather than overwrite. Dashboard shows today's schedule based on trip timezone and compact estimate vs actual (expand details).
5. Expense tracker -> unified Planned / Recorded / All view, filters; planned cards do not count as paid. Quick Add from phone or Record Expense on plan card -> prefilled link/category, amount, title, date/time today, payer current user, eligible members default, equal/exact split, optional link, review calculated shares -> save atomically -> update balances/analytics on all devices. If membership changes before save, return updated eligibility and require review, not silent split. Edit or void only by creator/admin before close; versions protect stale forms.
6. Analytics -> group/personal tabs; full-trip KPIs, budget bar, category donut, daily bars, cumulative trajectory, paid vs share, estimate vs actual phase list/chart, personal summary and settlement preview. Tap/hover exact values, category/date filters navigate to matching ledger records. Current personal view always defaults to authenticated member. Filter scope shown; do not mix filtered and full-trip values. Inactive members retain permitted historical views.
7. Poll -> active member creates question and options -> one vote each/change until closed -> view result -> authorized user manually applies decision to itinerary. Activity log lists changes and actor/time.
8. Admin starts trip -> ongoing; on return review settlement preview -> close and freeze ledger -> payer marks external payment made -> recipient confirms/rejects -> outstanding balances updated -> all confirmed -> completed/archived history. In V1 no actual money transfer or reopening.
9. Currency setting -> change preferred display currency -> summaries/charts convert using current cached labelled rate and precision; ledger remains unchanged. Expense entry and settlement show trip currency with converted preview. No cross-currency sum of canonical balances; if showing aggregate across trips, convert individually with timestamp or group by currency when rate missing.
10. Approved demo: `/demo` no-login isolated local fixture with clear demo banner, reset and optional simulated member switch; use same UI and pure calculations via a sandbox adapter. Do not write unauthenticated demo mutations into production trip data. For genuine server collaboration and auth evaluation, supply a separate authenticated two-account test path (demo does not replace it). No server-backed demo in V1.

Desktop: sidebar overview/itinerary/expenses/members/analytics/settlement, polls/activity/settings secondary. Mobile: bottom Overview/Plan/Money/Group, persistent Add Expense quick action, additional menus for analytics/polls/settings. Same pages and services, adaptive layout. No separate app. Accessibility: touch targets, keyboard reorder, visible focus, readable contrast, no hover-only functions.

## 8. Analytics design references and implementation

Use shadcn/ui + Recharts; UI_SPEC.md governs styling. Shared semantic tokens, explicit currency/date labels, tabular numerals; cards and charts responsive; empty/loading/error states. Desktop grid with headline KPIs, category/daily charts, full-width cumulative and member comparisons; mobile stacked. Group and personal endpoints return canonical integer values; convert only presentation. Use a consistent category palette; comparison colors and status colors distinguished by text/signs, not color alone. Avoid fake trend deltas and future actuals.

| Section | UI | Direct reference |
|---|---|---|
| Financial KPIs | compact cards; budget/actual/remaining/estimate/average/outstanding | https://blocks.tremor.so/blocks (KPI Cards) |
| Budget | progress bar, explicit over-budget number, no divide-by-zero | https://www.tremor.so/docs/visualizations/progress-bar |
| Category | donut with center total and labelled list, tap drill-down | https://ui.shadcn.com/charts/pie |
| Daily | rounded bars with interactive day selection, zero days | https://ui.shadcn.com/charts/bar |
| Cumulative | line/area, dashed budget threshold, real recorded dates | https://ui.shadcn.com/charts/area ; https://ui.shadcn.com/charts/line |
| Paid vs share | grouped bars, accessible table; horizontal mobile | https://www.tremor.so/docs/visualizations/bar-chart |
| Estimate vs actual | grouped comparison, per-item completion and variance | https://ui.shadcn.com/charts/bar ; https://www.tremor.so/docs/visualizations/barlist |
| Personal | cards + compact category bars, payable/receivable | https://www.tremor.so/docs/visualizations/barlist |
| Settlement | actionable transaction cards, statuses/progress | https://blocks.tremor.so/blocks |

Overall layout reference: https://ui.shadcn.com/blocks . Financial product references: https://www.splitwise.com/pro and https://support.stripe.com/questions/dashboard-home-page-charts-for-business-insights . Implementation docs: https://ui.shadcn.com/docs/components/base/chart . Reference links are design examples, not exact screenshots or an endorsement of external paid templates.

## 9. Migration and implementation order

1. Auth/profile/trips/membership/RLS and public deploy skeleton.
2. Stops/segments/activities + route transaction + tests.
3. Planned costs/expense splits + deterministic ledger/permissions + tests.
4. Analytics/settlement optimization + closure transaction + tests.
5. Invites/QR/polls/log/realtime/refetch; dashboard and responsive mobile flows. Build essential link invitation earlier alongside membership.
6. Demo, incognito and actual-phone tests, README and final deploy. Optional basic PWA or Maps shortcut only after core works.

The final UI theme, threshold, FX policy and demo adapter are resolved in PRODUCT_SPEC.md. Follow DEVELOPMENT_PLAN.md for sequence; this is not executed SQL. This is a logical model, not a run or verification of SQL migrations; Codex must implement and test constraints, policies and transaction functions.
