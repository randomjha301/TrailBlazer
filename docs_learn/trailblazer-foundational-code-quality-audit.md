# TrailBlazer foundational code quality audit

**Reviewed baseline** · `learnings` at `d9e1f2f`. The working tree was clean when the audit began. Paths and line numbers refer to that local revision. The audit uses local source, configuration, and test inspection. Test suites, coverage, lint, type checking, build, browser checks, and database checks were not run. No deployed behavior, timings, or usage telemetry was measured. SQL findings describe what the checked-in migrations define when applied in order. `docs/PROGRESS.md` contains historical results and owner-reported deployment status.

## The five most important findings

| Priority | Finding | Severity | Why it matters |
| --- | --- | --- | --- |
| 1 | [F1. Expense review has different guarantees in demo and production](#f1-expense-review-and-validation-diverge) | Medium | A demo expense can pass conditions that production rejects, despite both using the same review form. |
| 2 | [F2. Settlement has two authoritative implementations for their respective environments](#f2-settlement-parity-crosses-a-language-boundary) | Medium | TypeScript optimizer tests can pass while production SQL changes transfer behavior. Financial errors would have high impact, but this review did not establish a discrepancy in the optimizer itself. |
| 3 | [F3. Itinerary reads depend on the full ledger](#f3-itinerary-pays-for-a-full-ledger-read) | Medium | A financial RPC or response-schema failure can prevent people from opening the route. |
| 4 | [F4. Demo isolation depends on supplying an optional transport](#f4-shared-controls-default-to-production-http) | Medium | Current demo mutation call sites are wired locally. Omitting one prop in a future change would send a request to the production API path. |
| 5 | [F5. The catch-all API confuses input and output validation failures](#f5-the-api-handler-mixes-routing-and-error-ownership) | Medium | A response mismatch between SQL and TypeScript can be presented as a client input error, making incidents harder to diagnose. |

## 1. Repository architecture

| Concern | Actual locations and responsibilities | Where the boundary blurs |
| --- | --- | --- |
| UI and presentation | `src/app/(public)` contains landing, login, join, demo, and legal pages. `src/app/(workspace)` contains trip and account pages. `src/components` organizes React UI by feature, including `account`, `activity`, `demo`, `expenses`, `itinerary`, `layout`, `polls`, `reporting`, `shared`, `trips`, and `ui`. | Server pages compose queries, which fits their role. Several client components also assemble requests, implement workflow state, and choose transport. Demo itinerary mutates the local trip directly inside its form component. |
| Application workflows and services | `src/server/{trip,expense,itinerary,reporting,collaboration}-service.ts`, `src/server/trip-page.ts`, `src/app/api/v1/[...path]/route.ts`, and client hooks/forms. `src/demo/service.ts` runs most demo actions. | `src/server` mixes use-case orchestration, Supabase mappings, and HTTP-oriented errors. The API mixes routing, input validation, aggregation, and exception classification. |
| Domain and business logic | `src/domain/expense-splitting.ts` handles splits and expense-time participation. `settlement.ts` optimizes plans. `reporting.ts` handles conversion and date-series shaping. `ledger-money.ts` formats monetary values and identifies cost targets. SQL owns production expense writes, settlement, route topology, and aggregates. | `src/domain` is only one location for business rules. Its dependencies on contract-derived types are mostly type-only, but currency logic and display strings also live in the domain/contracts boundary. `src/demo/trip.ts` contains fixture data alongside reusable-in-principle projections and rules. |
| Persistence and database access | `src/server/supabase.ts` creates the cookie-scoped client. Services call `.from` or `.rpc`. `supabase/migrations` defines tables, RLS, constraints, transactions, triggers, and reporting queries. | Services accept the concrete Supabase client type. Some cross-feature reads retrieve larger projections than the caller needs. Demo stores a validated JSON snapshot in browser `sessionStorage` through `DemoWorkspace`. |
| Validation | `src/contracts/{trips,crew,activity,expenses,itinerary,polls,reporting,api-response}.ts` has Zod inputs, rows, and envelopes. PostgreSQL enforces constraints and contextual rules. Demo assembles a local snapshot schema in `src/demo/trip.ts`. | The same exception class covers client input and database response validation. Shape checks use shared schemas, while payload/context rules also exist in independently maintained code. |
| Authentication and authorization | `src/app/auth/actions.ts`, `src/app/auth/callback/route.ts`, `src/proxy.ts`, `src/server/{session,origins,trip-page}.ts`, and the authenticated API. SQL uses `auth.uid()`, membership/role checks, RLS, and restricted RPC grants. | Auth refresh and server client creation both configure cookies for different execution contexts. The public Phase 1 sample is selected inside an authenticated-workspace route before the account gate. |
| Demo infrastructure | `src/app/(public)/demo/page.tsx`, `src/components/demo`, `src/demo/{service,trip}.ts`. | Three responsibilities coexist within the demo workspace component: session lifecycle, workspace rendering, and analytics aggregation. Itinerary uses a separate direct-commit path from the expense/poll/settlement adapter. |
| Shared utilities | `src/lib/utils.ts`, `src/lib/destinations`, `src/components/shared`, and feature-local helpers such as `src/components/account/crew-dates.ts`, `src/components/expenses/ledger-context.ts`, and `src/components/itinerary/itinerary-view.ts`. | A cross-feature date helper and generic mutation plumbing appear to belong to Account and Expenses based on their paths, obscuring actual ownership. |
| Tests | `tests/unit`, `tests/e2e`, and rollback fixtures in `supabase/tests`. | Unit and SQL fixtures exercise different execution paths. The inspected tests contain targeted cases for both paths, with no common fixture driver comparing the two implementations. |

```mermaid
flowchart TD
  subgraph Live[Authenticated workspace]
    Page[Server pages]
    API[API dispatcher]
    Auth[Verified session]
    Services[Feature services]
    SQL[Supabase RLS and RPCs]
    Page --> Services
    API --> Services
    Page --> Auth
    API --> Auth
    Services --> SQL
  end
  subgraph Demo[Public interactive demo]
    Local[Demo workspace]
    Sim[Local simulator]
    Store[Tab session storage]
    Local --> Sim
    Local --> Store
  end
  Controls[Shared React controls]
  Contracts[Shared Zod contracts]
  Domain[TypeScript helpers]
  Page --> Controls
  Local --> Controls
  Controls -->|Live HTTP| API
  Controls -->|Injected demo transport| Sim
  Services --> Contracts
  Sim --> Contracts
  Controls --> Domain
  Sim --> Domain
```

The placement rule that best fits this repository is to keep a rule with the state it must protect. Production needs the SQL transaction for membership, locking, concurrency, and persisted shares. Demo needs local state, synthetic identities, and immediate updates. Both can share the vocabulary and portable behavior without giving the simulator access to a production transaction.

## 2. Production and demo, feature by feature

| Workflow | Shared in executable source | Production path | Demo path and deliberate scope differences |
| --- | --- | --- | --- |
| Expense entry | `ExpenseEntry`, `LedgerDialog`, `useLedgerWrite`, `expensePreviewInput`, `expensePreview`, `ledgerWrites.create_expense`, `itineraryTargets`, `splitExpense`, `expenseEligibility`, `validateExpenseParticipants`, and trip money/date helpers. TypeScript drives the common form's live feedback and demo write math. Production's eligibility endpoint also uses `expenseEligibility`. | `ExpenseTracker`, `QuickLedgerExpense`, or `ItineraryCosts` opens the form. HTTP preview and save go through `expense-service.ts` to `preview_trip_expense` and `write_trip_ledger`. SQL owns authoritative splits, version checks, and atomic persistence. Estimates, expense edits/voids, history, filters, and paging are present. | `DemoWorkspace` sends preview/create through `applyDemoRequest`. `demoFinancials` projects local plans and balances. Separate simple planned/recorded lists show the seeded estimates and recorded splits. The local adapter has no estimate-write, expense-edit, or void branch. |
| Overview and money | `TripCover`, `FinancialSummary`, `RunningBalances`, `formatLedgerMoney`, category labels and cost target helpers. | The overview renders trip metadata, schedule, SQL financials, and a display FX quote when available. | A distinct overview composition reads INR-only demo projections. Data shapes are checked by the demo snapshot schema, including shared `expenseRow`, `planRow`, `itinerarySnapshot`, `itineraryEvent`, `tripStatus`, and `settlementTransfer`. The TypeScript `Financials` type is shared. Demo constructs that object locally. |
| Settlement | `SettlementBoard` and its dialog, `useLedgerWrite`, `settlementWrites`, and the `Settlement` shape. | Server RPCs compute suggestions and validate start, close, early payment, and final transfer transitions. | Local `settle` performs the same classes of actions for simulated members. `demoSettlement` invokes TypeScript `optimizeSettlement`. The authoritative production optimizer runs in SQL. The fresh demo seeds an ongoing trip, so start is implemented locally but is outside the ordinary fresh-demo flow. |
| Itinerary | `itinerarySnapshot`, `itineraryWrites.add_activity` and `.edit_stop`, `travelModes`, and local-time helpers. `RouteRibbon` is reused by demo and the Phase 1 sample. | `ItineraryBoard`, `StopCard`, `ItineraryEditor`, `useRouteReorder` and `write_trip_itinerary` implement full editing, reordering, archival, and revision checks. | `DemoItinerary` renders its own stop and activity forms. It edits stop details and adds activity titles, then commits a cloned snapshot. It carries the shared version and request-ID fields through schema validation without running production's concurrency or idempotency protocol. |
| Analytics | `CategoryChart`, `TrendChart`, `ComparisonChart`, `reportDays`, category labels, and money formatting. | `trip_analytics` aggregates in SQL. `AnalyticsReport` prepares display values, group/personal views, drilldown links, phase and plan comparisons, and display FX. | `DemoAnalytics` totals categories and dates in React and uses `demoFinancials` for the ledger summary and paid/allocated comparison. Its group charts omit the authenticated scope and filter workflow, drilldowns, and FX. |
| Polls and activity | `PollBoard`, `ActivityList`, `useLedgerWrite`, `pollInput`, `pollWrites`, and `MAX_POLL_OPTIONS`. `PollSnapshot` is the shared presentation type. | The poll RPC validates votes and role permissions. The database closes open polls on ledger closure. Activity reads use an authenticated feed with filters and cursors. | Local vote state uses a member-to-option map. `demoPolls` marks all polls closed in its projection once a trip closes. `demoLog` caps the local feed at 50. The activity list receives those events directly. Crew management, invites, account profile, and realtime collaboration have no demo implementation. |

**Read and write trace.** The public page mounts `DemoWorkspace` (`src/app/(public)/demo/page.tsx:1–7`). It restores a Zod-validated snapshot or seeds a fresh one, stores a single versioned key in tab storage, and switches actor by changing `memberId` (`src/components/demo/demo-workspace.tsx:22–24,86–126,134–161`). Expense, settlement, and polls receive local transport at lines 205–211. Demo itinerary commits directly at `src/components/demo/demo-itinerary.tsx:20–49`. The demo page is outside the Supabase proxy matcher (`src/proxy.ts:29–31`), and the audited demo paths do not import a production server service or initialize a Supabase client. Shared HTTP fallback remains reachable if a caller omits transport, as described in F4. The unit test that stubs `fetch` is scoped to local expense preview and save (`tests/unit/demo.test.ts:27–44`), so it cannot establish network isolation for the mounted page or other panels. Normal page assets and navigation are outside the demo-trip write boundary.

## 3. Evidence and findings

“Verified” means the code path or divergence is visible in source. Any impact that needs live workloads or a specific runtime fault is called out explicitly. Severity reflects consequence and exposure on the inspected paths. Confidence reflects the quality of the evidence.

### F1. Expense review and validation diverge

**Medium · High confidence · Verified by source.** DRY applies to rules and guarantees as well as allocation code.

Demo uses a trip-wide revision for preview and save. Production's preview fingerprints the actual financial input and membership versions, then its write independently validates the selected plan.

`src/demo/service.ts:21–27,100–106` and `src/demo/trip.ts:114–116,163–165`:

```ts
return { currency: "INR", amountMinor: data.amountMinor, splits, eligibilityFingerprint: demoFingerprint(trip) };
if (input.eligibilityFingerprint !== preview.eligibilityFingerprint) throw unavailable();
return trip.revision.toString(16).padStart(64, "0");
if (input.plannedCostId) return trip.plans.find(({ id }) => id === input.plannedCostId)?.title;
```

`supabase/migrations/20261208150000_trip_ledger.sql:162–181,274–284`:

```sql
select encode(extensions.digest(jsonb_build_array(code,occurred,payer,amount,shares,p_input->'split'->>'type',
  override_dates,reason,(select jsonb_agg(jsonb_build_array(id,version) order by id)
  from public.trip_members where trip_id=p_trip))::text,'sha256'),'hex') into signature;
```

Production checks expected currency and requires a reason when overriding dates. The shared Zod shape makes those fields individually optional (`src/contracts/expenses.ts:25–44`), and the demo adapter does not implement those contextual checks. A linked plan checking only its existence is also weaker than the live write's current-currency and non-cancelled checks. The current form supplies currency, checks the override reason, and filters plans (`src/components/expenses/expense-entry.tsx:80–101`, `src/components/expenses/ledger-ui.tsx:13–24`). This limits exposure on the normal path. A same-revision demo save that changes a reviewed field while keeping the old fingerprint passes the fingerprint comparison. A poll change can have the opposite effect and invalidate an otherwise unchanged demo expense review.

Retry semantics also differ. The local adapter returns the current snapshot when the trip's bounded list already contains the key (`src/demo/service.ts:90–99,137–138`). Production scopes replay to the authenticated actor and checks both operation and payload hash (`supabase/migrations/20261208090100_auth_trip_functions.sql:14–25`). Reusing a key with a changed payload is a conflict in production and an ignored request in demo. The shared form generates a distinct key when its request payload changes, limiting this difference in the ordinary workflow.

**Possible improvement and risk.** Define which review invariants the demo promises and use the same table of scenarios for the local adapter and rollback SQL tests when authorized. Check accepted/rejected outcomes and resulting allocations. Token strings and server transaction details can differ. Tightening validation may change what old demo snapshots accept. Keep existing review and retry behavior while making the change.

### F2. Settlement parity crosses a language boundary

**Medium · High confidence · Verified duplication and one transition difference. Optimizer output drift is suspected, with no mismatch established.** Exact search is required complexity for the approved feature.

`src/domain/settlement.ts:11–30,35–53` uses a mask-based search and `const exact = members.length <= 10`. The effective production implementation uses corresponding states and the same threshold (`supabase/migrations/20261208162000_early_settlement.sql:40–94`):

```sql
if n<=10 then
  size := 1 << n;
```

```sql
score := best[previous]+(sums[mask]=0)::integer;
```

Demo also reproduces reservation and candidate filtering (`src/demo/trip.ts:118–145`, `supabase/migrations/20261208162000_early_settlement.sql:28–41,96–110`). A concrete workflow difference exists at trip start. Demo checks `board.canManage` and planning status before setting `ongoing` (`src/demo/service.ts:30–38`, `src/demo/trip.ts:84–88,139–144`). The production status trigger additionally requires an active admin at that moment (`supabase/migrations/20261208161000_trip_start_participation.sql:3–17`). This is a latent difference for synthetic planning states. The normal seed is already ongoing (`src/demo/trip.ts:70–74`).

**Consequence.** A change in threshold, ordering, early-payment reservations, or lifecycle eligibility has to be considered on both paths. The TypeScript test suite's brute-force oracle and threshold cases (`tests/unit/settlement.test.ts:35–76`) exercise the simulator's optimizer. The SQL fixtures assert production behavior on their own scenarios (`supabase/tests/analytics_settlement.sql:57–67`, `supabase/tests/early_settlement.sql`).

**Possible improvement and risk.** Start with canonical ledger vectors and measure both implementations against reconciliation, minimum transfer count for small ledgers, threshold handling, and reservation outcomes. Assert transfer ordering where it is part of the interaction contract. Several plans can be equally optimal. Over-specifying ties can make harmless changes fail a test. Moving optimization outside the database write transaction would require a new stale-read and concurrency design.

### F3. Itinerary pays for a full ledger read

**Medium · High confidence · Verified dependency and failure propagation. Performance impact is unmeasured.** Linking an expense to a stop is necessary product coupling. Making the route depend on every balance and ledger event is avoidable.

`src/app/(workspace)/trips/[tripId]/itinerary/page.tsx:14–20`:

```tsx
const [itinerary, history, ledger, members, rate] = await Promise.all([getItinerary(db, tripId), getItineraryActivity(db, tripId),
  getFinancials(db, tripId, true), roster(db, tripId), getRate(trip.base_currency, profile?.preferred_currency ?? trip.base_currency)]);
```

`src/app/api/v1/[...path]/route.ts:107–110` also loads full `getFinancials` to return just linked plans and item costs for the itinerary endpoint. `src/server/expense-service.ts:9–14` tolerates only `PGRST202` in this mode, then parses the whole response. SQL produces item and plan costs, recent ledger events and balances (`supabase/migrations/20261208150000_trip_ledger.sql:368–402`). The itinerary's cost UI reads the relevant item, plans, ledger permissions/currency, and form context (`src/components/expenses/itinerary-costs.tsx:17–26,40–64`). Conversely, the Expenses page needs itinerary targets for linking but fetches a full itinerary snapshot (`src/app/(workspace)/trips/[tripId]/expenses/page.tsx:21–32`).

**Consequence.** An incompatible balance or recent-event row can reject the financial read and thereby the route page's entire `Promise.all`, even when the itinerary RPC succeeds. Broader queries and serialized data also warrant measurement as trips accumulate entries.

**Possible improvement and risk.** Define a small read projection for itinerary cost cards and a target projection for expense linking. Keep one authoritative definition for item totals. Consider a route that renders its core data and shows a scoped financial error when appropriate. Confirm authorization, historical links, consistency under refresh, and cache behavior. Splitting one read into several may increase calls or expose mixed revisions, so measure before deciding.

### F4. Shared controls default to production HTTP

**Medium · High confidence · Verified fallback. A current demo trip data leak or production write was not observed or established.** This is an inversion-of-control design with a permissive default.

`src/components/expenses/ledger-ui.tsx:27–32,65–74` and `src/components/expenses/expense-entry.tsx:96–101`:

```ts
response = await fetch(`/api/v1${path}`, {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
});
await (local ?? ledgerRequest)(path, method, { ...values, idempotencyKey: key });
if (!local) router.refresh();
```

`src/components/demo/demo-workspace.tsx:134–139,205–211` consistently supplies `transport` to all three HTTP-capable shared components. The real endpoint still requires an authenticated session and SQL authorization (`src/app/api/v1/[...path]/route.ts:28–35`, `supabase/migrations/20261208150000_trip_ledger.sql:211–221`).

**Consequence.** A new demo consumer that forgets to pass the prop could attempt an authenticated API request, disclose locally entered demo data to that endpoint in the request, and display a misleading error. The current demo use of fake trip IDs and server membership checks provides additional boundaries.

**Possible improvement and risk.** Require a transport at the shared control boundary and choose HTTP explicitly in live wrappers and the local adapter explicitly in demo. Keep refresh/navigation callbacks separate from transport, since a transport could still be live HTTP. Verify expense preview and save, polls, and settlement through mounted controls. Changing signatures can affect keyboard focus restoration, refresh, and retry behavior across all call sites. A general persistence framework would add more surface than this change needs.

### F5. The API handler mixes routing and error ownership

**Medium · High confidence · Verified error classification. No runtime contract failure was reproduced.** The single handler centralizes useful auth/origin gates but also matches routes, composes projections, maps errors, and classifies Zod failures.

`src/app/api/v1/[...path]/route.ts:81–89,107–118,192–199` and `src/server/expense-service.ts:9–14`:

```ts
return financials.parse(value);
```

```ts
const status = error instanceof service.ServiceError ? error.status : error instanceof z.ZodError ? 422 : 500;
const fieldErrors = error instanceof z.ZodError ? z.flattenError(error).fieldErrors : undefined;
```

**Consequence.** An invalid SQL response and an invalid user request can produce the same `422 INVALID_INPUT` envelope. The developer or user may investigate form fields when an RPC projection or deployed schema actually changed. Route registration and behavior changes also concentrate in one file. For example, analytics date shaping appears in both the catch-all and `AnalyticsReport`, using the same helper but with independent query handling (`src/components/reporting/analytics-report.tsx:30–54`, `src/app/(workspace)/trips/[tripId]/analytics/page.tsx:12–22`). The page intentionally falls back on invalid query values while the API parses strictly. That decision should be explicit if both entry points are retained.

**Possible improvement and risk.** Give request parsing and upstream response parsing distinct failure types with safe diagnostics. As the API changes, extract feature-level handlers behind the current common gates. Avoid replacing routing with a new framework until the route table needs it. Regression checks would need to protect status codes, Origin enforcement, authentication, method matching, error envelopes, and the SSE response.

### F6. One revision carries itinerary, ledger, settlement, and poll changes

**Medium · High confidence · Verified mechanics. Refresh overhead and conflict frequency are unmeasured.** A trip-level invalidation channel is a reasonable way to keep views fresh. Reusing the same value for financial concurrency introduces extra semantic coupling.

`supabase/migrations/20261208160000_analytics_settlement.sql:132–135` and `supabase/migrations/20261208163000_polls_activity.sql:108–124`:

```sql
select encode(extensions.digest(jsonb_build_array(t.id,t.status,t.version,t.itinerary_revision)::text,'sha256'),'hex')
```

```sql
update public.trips set itinerary_revision=itinerary_revision+1 where id=p_trip;
```

An actual vote change can invalidate a settlement closure or early-payment snapshot with no change to debt; `write_trip_settlement` checks the fingerprint at `supabase/migrations/20261208162000_early_settlement.sql:158–163,179–187`. An itinerary edit also increments the revision (`supabase/migrations/20261208140000_trip_itinerary.sql:207–214`). Realtime listens for any update to the trip row and emits an itinerary event (`src/server/itinerary-events.ts:37–43`). Visible subscribers refresh the whole route after a debounce (`src/components/itinerary/itinerary-refresh.tsx:13–29`), including analytics and expenses.

**Possible improvement and risk.** Document the broad invalidation semantics before changing them. If unrelated conflicts are material, separate the finance snapshot revision from the refresh signal while maintaining the current lock ordering. A narrower snapshot must still cover inputs that affect settlement or closure, including confirmed and pending payments, expenses, relevant plan changes, and status. Missing a write would allow a stale decision, a worse failure than extra conflicts.

### F7. Production ledger calculates a balance projection twice in source

**Medium · High confidence · Verified projection structure. Actual cost is unmeasured.** This is forward-migration debt, distinct from the legitimate reuse of a canonical balance function.

`supabase/migrations/20261208160000_analytics_settlement.sql:61–67`:

```sql
alter function public.trip_financials(uuid) rename to trip_ledger_financials;
```

```sql
select jsonb_set(public.trip_ledger_financials(p_trip),'{balances}',trailblazer_private.balance_rows(p_trip))
where trailblazer_private.is_member(p_trip)
```

The renamed function still assembles the original paid-minus-share balances (`supabase/migrations/20261208150000_trip_ledger.sql:351–357,393–402`). Its wrapper replaces that field with the settlement-aware projection. `trip_ledger_financials` is therefore still on the call path. The superseded field is the obsolete part. The `settlement_plan(uuid)` historical implementation is also replaced by the wrapper in the later migration (`supabase/migrations/20261208162000_early_settlement.sql:91–94`). Historical SQL remains useful for migration order and review.

**Consequence.** Two balance definitions in the ledger read make it easy to patch the wrong calculation and can perform extra aggregation. **Possible improvement and risk.** Profile the read before optimizing. If justified, use a forward migration to have the current read assemble the settlement-aware projection once and explicitly check dependencies, security-definer behavior, grants, and compatibility before retiring the wrapper/helper pair. Editing old migrations would make already-applied environments diverge from fresh ones.

### F8. Analytics and the demo itinerary duplicate narrow projections

**Low · High confidence · Verified.** SQL and demo can use different storage and still agree on inputs, aggregation rules, and presentation conventions. Right now several of those decisions are embedded in rendered components.

`src/components/demo/demo-workspace.tsx:30–45`, `src/components/reporting/analytics-report.tsx:10,41–50`, and `supabase/migrations/20261208162000_early_settlement.sql:239–270`:

```ts
categories.set(expense.category, (categories.get(expense.category) ?? BigInt(0)) + minor);
```

```ts
label: categoryLabels[category], value: Number(value), amount: amount(String(value)), fill: palette[index % palette.length],
```

Production assigns a fixed color per category, while demo assigns a color by encounter order. The production SQL excludes future-dated entries, and the demo aggregator excludes voided rows but does not independently filter future timestamps. Ordinary demo entry rejects future expenses, so the latter difference affects injected or stale synthetic state rather than the current input path. Separately, demo itinerary sums money from raw arrays (`src/components/demo/demo-itinerary.tsx:55–60`), while its demo ledger already filters voided entries and excludes cancelled estimates (`src/demo/trip.ts:90–97`). A restored snapshot containing a voided payment or cancelled plan could therefore show different stop totals and expense summary totals. The ordinary demo doesn't expose those mutations.

**Possible improvement and risk.** Share a stable category-to-color mapping and reuse a local money projection for demo route and summary when they are meant to report the same totals. Keep group-only demo analytics and production personal reporting as different workflows. A single shared full report component would impose scope, filters, links, and FX where there is no requirement for them. Compare representative screenshots manually only if a later change affects the visual contract.

### F9. Generic infrastructure lives inside feature modules

**Low · High confidence · Verified.** The relevant concern is change coupling (SRP and dependency direction), rather than the number of files.

`src/server/expense-service.ts:5–7`, `src/server/trip-service.ts:12–29`, and `src/components/polls/poll-board.tsx:4–6`:

```ts
import { roster, ServiceError, unwrap } from "./trip-service";
import { useLedgerWrite, type LedgerTransport } from "@/components/expenses/ledger-ui";
```

The roster dependency is necessary for eligibility. Generic SQL error translation could change independently of trip CRUD or invitation logic. Polls and settlement need retry and transport behavior, but import it from a file that also manages expense link options and a dialog (`src/components/expenses/ledger-ui.tsx:13–24,27–77,79–98`). The account-side `MutationForm` repeats some of the same network/envelope/key lifecycle while adding status callbacks and navigation (`src/components/account/mutation-form.tsx:36–73`).

**Consequence.** Error mapping, retry changes, and feature UI share ownership, increasing the review surface. A retry fix made in one client path can be missed in another. **Possible improvement and risk.** Extract only genuinely common transport and error primitives when there is a concrete maintenance need. Preserve `MutationForm`'s rejected-status callback and `useLedgerWrite`'s injected transport behavior. A generic repository or universal form abstraction would obscure use cases and introduce extra indirection without a demonstrated need.

### F10. The Phase 1 sample remains an active second demonstration

**Low · High confidence · Verified active path. Whether it is obsolete is a product decision.** The staged scaffold is now a maintained public path with its own form, fixture restrictions, and test expectations.

`src/app/(workspace)/trips/[tripId]/overview/page.tsx:23–26`:

```tsx
if (tripId === referenceTrip.id) return <SampleOverview />;
const { db, trip, profile } = await tripForPage(tripId, "overview");
```

The slug comes from explicitly synthetic data (`src/components/trips/reference-data.ts:1–4`). The sample renders its own `QuickExpenseSheet` (`src/components/trips/trip-overview.tsx:1–22`) with `referenceEqualShares` and `referenceExactShares` (`src/components/expenses/quick-expense-sheet.tsx:7–9`). Both helpers delegate to the shared `splitExpense` and retain their own fixture input and output handling (`src/components/expenses/reference-expense.ts:1–30`). `RouteRibbon` still imports INR-only `formatReferenceAmount` (`src/components/itinerary/route-ribbon.tsx:1–6,16–18`, `src/components/trips/reference-format.ts:1–9`). `tests/e2e/reference.spec.ts:8–40` explicitly exercises the sample path and labels. The public sample condition matches a fixed synthetic slug before auth. Real trip routes still use `tripForPage`.

**Consequence.** Sample, interactive demo, and authenticated workspace form three surfaces to explain and maintain. Keeping a labelled reference for design review can justify that cost. **Possible improvement and risk.** Decide whether the sample still serves that purpose. If retained, improve ownership and keep its display helpers scoped. If retired, handle old links, landing/not-found navigation, and tests, and preserve the design reference where the owner can find it. Treat the `allowPendingMigration` behavior separately as a compatibility path (`src/server/expense-service.ts:9–14`). Its retirement depends on supported deployment states, which this audit did not check.

### F11. Some Supabase error behavior depends on SQL prose

**Low · High confidence · Verified coupling. No current message mismatch was established.** Binding the service to SQLSTATE is useful. Binding distinct UI behavior to a complete SQL sentence couples the two layers more tightly.

`src/server/itinerary-service.ts:22–30`, `src/server/reporting-service.ts:38–50`, and `supabase/migrations/20261208140000_trip_itinerary.sql:171–176`:

```ts
if (result.error?.code === "PT422" && result.error.message === "Keep at least two stops on the route.") {
  throw new ServiceError(422, result.error.message);
}
```

**Consequence.** A wording-only migration can silently remove the app's specific feedback. For example, the status would stay 422 through the shared map, but the generic message would replace the explanation of the two-stop minimum. The settlement service has similar exact-message decisions for pending receipt and start eligibility.

**Possible improvement and risk.** Introduce stable narrowly scoped reason identifiers when those contracts next change. Keep status and a safe generic fallback for unknown reasons and version skew during deployment. A broad database adapter would not solve the semantic dependency by itself.

### Applying KISS and YAGNI here

The best simplicity gains are removing a duplicated projection (F7), separating request and response errors (F5), and making adapter selection explicit (F4). Each has a concrete behavior or maintenance benefit. A universal board, form, or data repository would make demo scope and SQL guarantees harder to understand (F8–F9). The inspection gives no evidence that TrailBlazer needs those abstractions. Keep the route lock and archive logic, integer arithmetic, and small-group optimizer. Each handles an approved invariant the simpler implementation would have to preserve.

## 4. What already works well

| Design choice | Evidence and practical value |
| --- | --- |
| Financial arithmetic has small, testable functions and clear units. | `src/domain/expense-splitting.ts:14–33` allocates remainders by stable ID and checks exact totals. `src/domain/settlement.ts:35–60` filters zero balances before applying the threshold and uses `BigInt`. `tests/unit/settlement.test.ts:8–32,35–76` uses reconciliation assertions and a separate brute-force oracle. |
| The database protects cross-record invariants where mutations occur. | `supabase/migrations/20261208090100_auth_trip_functions.sql:14–45` binds idempotency to actor, operation, and payload and locks the trip first. `supabase/migrations/20261208150000_trip_ledger.sql:264–325` checks versions and writes ledger, splits, activity and replay result transactionally. Historical expenses are voided with retained records. |
| Route reconciliation is a cohesive database operation. | `supabase/migrations/20261208140000_trip_itinerary.sql:24–71,136–142,207–223` validates neighbor gaps, uses integer midpoint/rebalance, archives obsolete legs, and keeps route updates transactional. That complexity serves history and concurrency. |
| Realtime delivers invalidations without exposing credentials or row payloads. | `src/server/itinerary-events.ts:4–13,22–49` authorizes the visible trip, sets the session server-side, and sends only refresh signals. Client fallback and cleanup are visible in `src/components/itinerary/itinerary-refresh.tsx:13–35`. |
| Display FX is isolated from canonical writes. | `src/server/reporting-service.ts:11–29` validates the provider response and caches quotes. `src/domain/reporting.ts:4–12` calculates display conversion, while ledger/settlement RPCs persist original minor units. |
| Demo reuses the highest-value controls without needing auth or a live transaction. | The same expense review, settlement board, and poll controls run against a local adapter. `tests/unit/demo.test.ts:15–60` covers separate seeds, round-trip serialization, basic retry, expense calculations without network access, and recipient confirmation. |

## 5. Existing quality tools and configuration

| Tool | Current configuration and diagnostic scope |
| --- | --- |
| ESLint | `npm run lint` executes `eslint . --max-warnings=0` (`package.json:12`). Next Core Web Vitals and TypeScript presets, plus generated-output ignores, are configured in `eslint.config.mjs:1–9`. The project config has no explicit dependency-boundary or complexity threshold. |
| TypeScript and Next type generation | `npm run typecheck` runs `next typegen && tsc --noEmit` (`package.json:13`). Strict, no emit, bundler resolution, isolated modules, and `@/*` are configured in `tsconfig.json:3–39`. The check covers inferred application and route types. The Supabase client factory at `src/server/supabase.ts:10–26` does not bind generated database schema types, so runtime Zod and database tests remain important for RPC payload/response drift. |
| Vitest and V8 coverage | `npm test` and `npm run test:coverage` (`package.json:14–15`). `vitest.config.mts:3–13` picks `tests/unit/**/*.test.ts`; V8 coverage limits sources to `src/domain`, `src/contracts`, and `src/demo`; it emits text and LCOV to `coverage/`. No coverage thresholds are configured there. Reported percentages would omit servers, UI, and SQL. |
| Playwright | `npm run test:e2e` and a tagged `test:screenshots` script exist (`package.json:16–17`). Default headless Chromium, two workers, reduced motion, automatic screenshots off, HTTP preflight, and `PLAYWRIGHT_BASE_URL` override are in `playwright.config.ts:3–24`. `artifacts/screenshots` is the output directory. The unrestricted suite still includes explicit screenshot calls in `tests/e2e/auth-trips.spec.ts:11,34`. In the sample spec, explicit captures are gated by `PLAYWRIGHT_CAPTURE` (`tests/e2e/reference.spec.ts:5,19,27,46,53`). This distinction matters when selecting a run under the screenshot restriction. |
| axe-core | `tests/e2e/accessibility.spec.ts:1–22` scans landing, privacy, terms, and the demo landing state against WCAG 2.0 and 2.1 A/AA rule tags. Its coverage is those states. |
| Supabase CLI and SQL fixtures | The CLI is declared in `package.json:48`. `supabase/tests` contains rollback fixtures for auth/trips, crew, itinerary, ledger, analytics/settlement, early settlement, and polls/activity. Representative rollback markers are `supabase/tests/trip_itinerary.sql:107`, `supabase/tests/trip_ledger.sql:197`, and `supabase/tests/early_settlement.sql:103`. No fixture ran during this audit. |
| SonarQube, Knip, jscpd, dependency-cruiser | No checked-in configuration or package scripts for these tools were found in the inspected repository. This says nothing about installations or services outside the repository. Dependency analysis would answer boundary questions like F9. Duplicate-text detection may surface TypeScript copies, but SQL/TypeScript rule parity in F1–F2 needs behavioral examples. Coverage indicates executed branches in the chosen scope. It cannot establish parity. |

## 6. Prioritized future work

1. **Specify expense and settlement parity first.** Identify must-match outcomes and deliberate demo simplifications. Use a small shared scenario list for rounding, participation cutoffs and overrides, plan linking, snapshot changes and retries, settlement reservation, and threshold behavior. Compare outcomes and persisted totals across executors when database testing is authorized.
2. **Make local versus HTTP transport explicit.** Keep shared controls. Exercise the mounted demo mutations and observe attempted API calls across expense, settlement, and poll actions. Keep simple local state handling for the simulator.
3. **Separate invalid request data from invalid upstream data.** Preserve the API envelope and common origin/session checks. Improve diagnostics before reorganizing the whole dispatcher.
4. **Measure the shared ledger and invalidation paths.** Trace which RPC or validation failures block itinerary and measure the cost of fetching broad projections and refreshing routes. Narrow the read models where evidence supports it. Address obsolete balance projection and finance-specific invalidation only once the full dependency list and rollout are understood.
5. **Remove accidental complexity during related changes.** Consolidate category presentation and generic HTTP error/retry primitives where behavior is shared. Decide the Phase 1 sample's purpose. Keep SQL transaction ownership, distinct simulator persistence, and the approved exact optimizer.

## 7. AGENTS.md guidance

The relevant rules are phase authorization and owner review (`AGENTS.md:3–10`), shared domain and adapter isolation plus server authority, integer accounting, locking/idempotency, and stale protection (`AGENTS.md:12–15`), and local tool, browser, database, and rollback discipline (`AGENTS.md:20–22,43–77`). This audit is a documentation-only learning request outside the numbered implementation phases. It has no infrastructure setup dependency and does not require an implementation phase acceptance run. The requested deliverable lives in `docs_learn`.

Potential wording improvements for a future owner-approved edit:

1. Add a paragraph covering documentation-only audits. Permit source inspection and requested report creation, state when phase-close verification applies, and require a clear record of checks actually run.
2. Clarify what “shared domain/service layer” means in a SQL-backed system. Keep production transactions in SQL, use portable pure helpers where useful, and require cross-adapter scenario coverage for financial rules the demo promises to mirror. Name deliberately limited demo workflows.
3. Make the demo transport boundary explicit. Require live and demo callers to choose their adapter, and define isolation as demo actions producing no authenticated trip API or Supabase calls. Specify a mounted-page check when headless testing is authorized.
4. Name the actual verification scopes. Distinguish unit tests, scoped coverage, rollback SQL fixtures, public accessibility scans, and independent signed-in acceptance. Clarify that automatic screenshot settings and explicit capture calls are different, and identify which suite selection is compatible with owner-led visual review.
5. Keep one clear statement of owner approval for remote writes, deployments, and merges. Keep the substantive safeguards already in the file, including target/history checks and production data separation.
