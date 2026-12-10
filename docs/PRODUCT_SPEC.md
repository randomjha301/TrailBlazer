# TrailBlazer — living product specification v1.0

Status: frozen functional specification after founder review, 7 December 2026. Deadline: 8 December 2026, 18:00 IST. This is a plan, not a claim that any feature has been implemented.

## Instructions for Codex

- Implement APPROVED scope first. Preserve the distinction between approved functionality and PROPOSED implementation details; do not silently treat open decisions as approved.
- User-controlled collaborative travel workspace, not an autonomous itinerary generator. One responsive web codebase, shared database and backend. Desktop emphasizes planning; mobile emphasizes quick actions. No separate mobile app.
- Deterministic financial calculations; never use an LLM for money. Validate writes and permissions server-side. Use migrations, tests, README, .env.example and a public deployment. Never commit secrets.
- Prioritize the official problem statement's compulsory features and edge cases over extras.

## APPROVED V1

### Account and trip workspace
- Google OAuth, profile, case-insensitive unique searchable username, private email, current/past trips and outstanding dues.
- Create trip with name, origin, destination, dates, budget (optional), and trip base currency per problem statement. Profile has preferred display currency; conversion mechanics approved below.
- Admin/member roles; member list includes role and participation start/end. Admin alone changes participation timestamps, closes trip, overrides date eligibility and manages trip settings. Active members edit shared itinerary and add expenses; edit own expenses, admin can edit others. Inactive members keep historical read/settlement access but cannot mutate itinerary or expenses. Do not delete financial identities.
- Invite using shareable link, username and QR code encoding a join link. Use expirable/revocable tokens and permission checks. No mobile contacts in V1.
- Trip states: planning, ongoing, settlement pending, completed. Closed trip financial records are locked; settlement actions remain available.

### Dashboard and itinerary
- Shared overview on desktop and mobile: journey summary, upcoming stop/segment, today's itinerary, total actual spend, estimate/budget progress, personal net balance, quick actions. Detail layout responsive.
- Separate stops and travel segments; add/edit/remove/reorder stops, including insertion in the middle. Six modes: car/cab, bus, train, flight, bike/two-wheeler, walking. Allow unset mode for newly formed segments until selected.
- Arrival and departure date/time, derived duration, notes; optional activities at each stop. Ask whether the user wants activities during planning; add/edit later.
- Preserve historical expenses when a stop, activity or segment is archived. Shared data visible to all authorized members. Activity log for relevant writes.
- Protect concurrent edits with record-level versions, transactional multi-row updates, and real-time change refresh (manual refresh fallback). No silent lost updates.

### Expense ledger
- Single expenses section, fixed and variable categories; title, amount, category (stay, food, transport, activities, shopping, other), date/time with today shortcut, single payer, selected split participants and split method. Equal and exact amount splits.
- At expense time, default participants are those with joined_at <= date and (left_at is null OR date < left_at). Allow deselecting eligible nonparticipants. Admin can explicitly include otherwise ineligible members; upfront fixed costs support explicit planned participants. Store splits permanently; no retroactive automatic recalculation.
- Use integer currency minor units. Equal split distributes quotient and remaining units deterministically by stable member ordering; exact split validates all nonnegative shares and exact sum. A payer can be a participant without owing themselves. Atomic expense + shares write, idempotency for retries, authorization and validation on server.
- Calculate paid, consumed and live net balance per member. Settlement confirmations update outstanding balances but never add to expenses or change original expense shares. No payment gateway.

### Analytics and settlement
- Required: total trip cost, per-member cost, category breakdown, day-wise spending, paid versus consumed, net balances and simplified settlement. Show live summaries and final report on trip closure. Budget vs actual approved. All analytics from previous discussion sections 4.1–4.8 are approved; visual composition approved in UI_SPEC.md.
- Use exact minimum-transfer optimization for small groups and deterministic greedy matching for larger groups. Distinguish pending, marked-paid and recipient-confirmed records. Only confirmed transfers adjust outstanding balances; prevent duplicate confirmations and invalid amounts.

### Collaboration and UX extras
- Group polls (one vote per member, allow change; simple vote counts), QR invitations, today's itinerary, budget tracking and audit/activity log.
- Mobile bottom navigation and quick expense entry, sensible defaults; desktop sidebar/detailed itinerary and analytics; both have access to essential functions.
- Demo: isolated seeded trip with multiple stops/modes, late joiner, early leaver, fixed costs, exact/equal splits, rounding and settlement. Real multi-user test must also work with separate accounts.

## APPROVED — design decisions following second founder review

1. **Itinerary–expense linking:** planned_costs records linked to stop, segment or activity, with title, estimate, optional expected participants and completion status. Actual expenses optionally reference one planned cost. Sum actual records for per-item actual totals; no double counting. Add from itinerary or tracker using the same service. Link optional; general expenses count in overall actual only. Validate same-trip relationship. Archive plan entities without deleting financial records. Dashboard shows totals plus compact per-phase estimates/actuals; expand for detail.
2. **Planned vs actual:** estimates never affect actual expenditure or balances. Keep estimate for comparison, even after payment. Actual payments are separate ledger entries; multiple partial payments possible. Completion/cancellation explicitly chosen; not inferred from estimate threshold. Estimated personal share only if planned split assumptions known. Distinguish budget, estimate, actual and remaining budget. Settlement transfers not spending.
3. **Route ordering:** row-level granularity and spaced BIGINT order_index (1000, 2000, 3000), unique per trip (deferrable constraint for rebalancing). Server takes neighbor IDs and route revision, locks trip row, validates revision and active adjacency, computes integer midpoint or rebalances, reconciles directed adjacency segments, increments revision and writes activity log in one transaction. Archive obsolete segments, keep unchanged ones, create unset modes on new pairs. Stop/segment/expense record versions catch stale edits. Segment edits and route structural changes must share locking/validation protocol. No floating point indices. Do not substitute dense reindexing without founder approval.
4. **Analytics additions:** group/personal toggle; cumulative budget line, estimates vs actual by plan item, settlement completion progress, compact personal category breakdown. Required charts: category donut, daily bars, paid vs consumed grouped bars, per-member table, settlement list. Include pre-trip expenses at real dates or labelled pre-trip bucket; include zero days. Average cost is not an individual liability. All chart totals use actual ledger only. Exact minimum-transfer search with pruning for small groups is required; greedy for large groups yields valid simplification (not always global minimum). Approved threshold: up to 10 nonzero balances, not total group size.
5. **Currency:** profile preferred_currency; trips.base_currency defaults to profile at creation and locks after first expense. Ledger uses trip base currency and integer minor units (ISO currency precision); account preference controls converted summaries only. Cached rate/source/as-of; unavailable rates show labelled original instead of fabricated conversion. Expense entry and settlement show canonical actual currency with optional converted preview. No multi-original-currency entry in V1 unless separately approved. Approved provider: Frankfurter v2; 24-hour fetch cache, source and publication date, same snapshot per report, stale fallback clearly labelled, original currency fallback when no rate. Supported: INR, USD, EUR, GBP, AED, SGD, THB, JPY, AUD, CAD, CHF, CNY, MYR, IDR, KRW. INR default. No hardcoded live rates.
## APPROVED — subsequent founder reviews

- Adopt the logical database architecture and user flows in `DATABASE_AND_USER_FLOW.md`; supersede its old open-decision labels with this specification. The migration SQL must still be implemented and tested.
- Exact minimum-transfer algorithm for at most 10 nonzero balances; greedy beyond 10.
- V1 uses deterministic gradient or appropriately licensed static destination covers, and external Open in Google Maps links. No dynamic photos or embedded maps.
- Visual personality: Playful Social (option D), light theme only. Violet/pastel design system approved; custom cartoons, original illustrations and mascot deferred to V2. Do not introduce inconsistent stock art. Page composition, tokens and chart styling approved as design baseline in UI_SPEC.md.
- Demo: one-click no-login browser-isolated sessionStorage sandbox with unique session identifier, fresh seed clone, simulated member perspective switch, reset/exit, relative dates, shared UI and pure financial logic through a demo service adapter. Never write demo changes to production. Clearly identify simulated identities. Real two-account production collaboration remains a separate acceptance test.

## Implementation baseline (approved UI/API; stack selected for delivery)

- Stack: Next.js/React/TypeScript, Tailwind/shadcn, Supabase PostgreSQL/Auth/Realtime/RLS/SQL RPC, Zod, Recharts, Vercel, Vitest; accessible reorder buttons first, optional dnd-kit; QR encoder. Use this stack as the delivery baseline; report material substitutions to owner before changing.
- Analytics design: shadcn/ui as primary UI system with Recharts; KPI cards, donut with center total, interactive rounded daily bars, cumulative line/area with budget reference, grouped paid/share bars (horizontal on mobile), per-item estimate/actual comparisons, personal breakdown, settlement progress and detail tables. Shared semantic colors, accessible legends, keyboard/tap tooltips, responsive charts, loading/empty/error states. Group and personal views share a common aggregate service. No future dates shown as actuals, no unpaid costs labeled savings. Chart links and schema proposal: `DATABASE_AND_USER_FLOW.md`.
- Exact settlement algorithm implementation (approved threshold): up to 10 nonzero balances, solve maximum disjoint zero-sum partitions using exact subset search with memoization and pruning, reconstruct deterministic transfers; above 10 use greedy debtor/creditor matching. Compute in integer minor units; show exact vs simplified algorithm accurately. Test against brute-force small cases.
- Basic PWA optional; no offline financial sync. External Maps links and static/gradient covers approved for V1.
- Database logical architecture and user flow approved; detailed implementation still requires migrations, code and tests. Approved API contract and page-specific UI baseline are in `API_CONTRACTS.md` and `UI_SPEC.md`. No code implemented by planning discussion.

## V2 backlog — do not implement now

See `V2_BACKLOG.md` for the separate confirmed backlog, including mobile contacts, checklist, receipt photos, booking documents, maps, route and accommodation suggestions, destination photos, real payments, offline expense sync, OCR, agentic assistant, custom cartoons/mascot and deferred PWA. Guest members and multiple participation intervals remain unapproved, not assumed V2.

## Acceptance tests and delivery

- Independent authenticated users share same trip and receive updates. Nonmembers cannot read/write private data. Inactive members cannot add new expenses but retain settlement access. Admin-only mutations enforced server-side.
- Mid-trip join excludes old expenses; early leave excludes later expenses; explicit admin override; payer in/out of selected group; selected subset; fixed costs entered before trip; equal 100.00/3 = 33.34+33.33+33.33 in INR; reject invalid exact sums; circular debts simplify; net balances sum to zero; confirmed settlements change only outstanding balances.
- Concurrent same-row edits reject stale update, independent edits succeed, same-gap inserts cannot corrupt route. Insertion/reorder/delete preserves valid active adjacent segments and historical expense links. Rollback on failure. Reconnect/refetch shows current data.
- Dashboard and analytics reconcile with ledger. Planned/actual totals never double count. Currency preference changes never mutate ledger. QR and link join same trip. Mobile quick expense flow usable at 360–390 px and on real device.
- Public URL verified in incognito, GitHub repository with setup and feature README, screenshots, deterministic late-joiner and settlement explanation, .env.example, no committed secrets. Demo seeded and isolated. Optional two-minute demo video.

Source: GDG IIT Patna × Hack2Skill group travel and expense problem statement, sections 4–11; user-approved decisions and proposals from planning conversation. Companion documents are learning material, not approval of proposed scope.

## Handoff authority
Read AGENTS.md and DEVELOPMENT_PLAN.md before implementing. UI and API docs split from approved combined plan; old versioned files are superseded. Owner explicitly approves phase progression. No code implemented by this handoff. Optional PWA is deferred by default unless explicitly approved after V1 passes.
