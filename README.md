# TrailBlazer

TrailBlazer is a responsive collaborative trip-planning and shared-expense workspace. It helps groups coordinate routes, stops, activities, planned costs, actual expenses, and settlements in one place, without generating an itinerary or moving money.

**Live application:** [trailblazer-eta.vercel.app](https://trailblazer-eta.vercel.app/)

The owner reported this deployment URL as verified on 8 December 2026. This Phase 7 review did not independently test the hosted site.

## The problem and solution

TrailBlazer addresses the group travel planning and shared expenses challenge. It is designed for the trip organizer coordinating friends who may join or leave on different dates and pay for different parts of the trip. Each trip uses one accounting currency, and travelers make settlement payments outside the app.

Group trips spread plans, decisions, and shared costs across messages and spreadsheets. TrailBlazer provides a shared itinerary and a versioned expense ledger, with trip-member permissions, live summaries, and an auditable settlement flow. Estimates remain separate from recorded spending, and settlement confirmations do not become expenses.

## Implemented features

- Google sign-in, profiles, trips, member roles, participation dates, and invitations by link, code, QR, or username.
- Responsive trip dashboard and ordered itinerary with stops, travel segments, activities, and planned costs.
- Expense ledger with equal or exact splits, participation eligibility, per-currency minor-unit arithmetic, expense editing/voiding, and multiple payments linked to a planned cost.
- Group and personal analytics, labelled currency conversion, and settlement previews and confirmations.
- Polls, trip activity history, and a no-login interactive demo.

Feature status and source mapping are summarized in the [requirement traceability table](#requirement-to-implementation).

## Try the demo

Open [the interactive demo](https://trailblazer-eta.vercel.app/demo?new=1). It uses synthetic identities and a fresh `sessionStorage` trip clone per launch. Try editing a stop, recording an expense, changing a poll vote, or marking and confirming a suggested settlement. **Reset demo** restores the seed and **Exit demo** clears that tab's session. Demo edits stay in the browser without writing to Supabase.

The demo is intentionally a subset of the authenticated application; see [Known limitations](#known-limitations).

### Late joiner and settlement walkthrough

1. In **Expenses**, open the recorded expense list. The ₹3,000.01 guesthouse deposit predates Mira's arrival. Asha's share is ₹1,000.01, and Dev and Neel each share ₹1,000.00. Mira shares the later coastal lunch, which occurred after she joined.
2. In **Settlement**, switch the **Acting as** selector to Neel or Asha. The seeded ₹250 payment from Neel to Asha is already confirmed. It reduces Neel's outstanding debt and the amount Asha is owed by ₹250 each. The recorded trip expenses still total ₹4,800.01.

## Technology and architecture

Next.js App Router, React, TypeScript, Tailwind CSS, customized Radix/shadcn-style components, Supabase Auth/Postgres/Realtime/RLS, Zod, Recharts, Vitest, and Playwright. npm and `package-lock.json` are used for dependency management.

```mermaid
flowchart LR
  Browser --> Next["Next.js pages and API"]
  Next --> Contracts["Zod contracts and domain logic"]
  Contracts --> Services["Server services"]
  Services --> DB["Supabase Auth, Postgres, RLS and RPCs"]
  DB --> RT["Realtime invalidation and refetch"]
  RT --> Browser
  Browser --> Demo["Demo adapter and sessionStorage"]
  Demo -. "local clone; no production writes" .-> Browser
```

Authenticated reads and writes go through the server application and Supabase policies/RPCs. Shared financial and itinerary state is persisted in Postgres; the browser refreshes authoritative data after invalidation. The demo uses a separate local adapter and session storage.

## Local setup

Requirements: Node.js 22.12 or newer and npm.

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

Set the Supabase project URL and publishable key in the ignored `.env.local` file. Do not put database passwords, OAuth client secrets, or service-role keys in browser-visible variables or source control. The public sample and demo can be explored without configuring Supabase; authenticated features require the project settings.

```powershell
npm.cmd run dev
```

Open `http://localhost:3000/`, then choose **Explore sample trip** or **Try the interactive demo**. Do not share or commit `.env.local`.

### Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key; database access remains subject to authorization policies |

These are the only application-configured environment variables found in source. `VERCEL` is supplied by the hosting platform. `.env.example` contains placeholders only; `.gitignore` ignores `.env*` while keeping the example file tracked.

### Database migrations

Migrations are versioned in [`supabase/migrations/`](supabase/migrations/). The owner reports that the Phase 6 migration is applied and verified. This repository's shared Supabase project has historically served development and production, so verify the linked target and migration history before any remote operation.

```powershell
npm.cmd exec -- supabase login
npm.cmd exec -- supabase link --project-ref YOUR_DEV_PROJECT_REF
npm.cmd exec -- supabase migration list --linked
npm.cmd exec -- supabase db push --linked --dry-run
```

Review the project and dry-run output first. Apply only after the owner explicitly approves the target and pending migrations:

```powershell
npm.cmd exec -- supabase db push --linked
```

Do not run rollback-only SQL fixtures against production or run them without explicit approval of a suitable test target. Phase 7 added no migration.

## Checks

```powershell
npm.cmd test
npm.cmd run test:coverage
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test:e2e
```

`npm.cmd test` runs Vitest. `npm.cmd run test:coverage` reports V8 coverage for domain, contract, and demo modules. `typecheck` generates Next.js route types before TypeScript checking. Playwright starts a local dev server unless `PLAYWRIGHT_BASE_URL` is set. Run `npm.cmd run test:e2e -- --grep "public page"` for the axe scans of the landing page, legal pages, and demo overview. `npm.cmd run test:screenshots` selects the screenshot-tagged cases. Set `PLAYWRIGHT_CAPTURE=1` to capture the reference-screen images under `artifacts/screenshots/`. The production build and live browser and phone review are owner-run release checks.

## Financial correctness

- Ledger amounts and shares use integer minor units with currency-specific precision. Equal division assigns remainder units deterministically by member ID; exact splits reject invalid, duplicate, or non-reconciling allocations.
- Default eligibility includes members at their join instant and excludes them at their leave instant. Admin overrides require authorization. Stored expense shares are not silently recalculated when membership changes.
- Planned estimates and their expected shares are separate from recorded payments. Multiple actual payments can reference one planned cost; estimates do not change balances or actual-spend totals.
- Net balance is paid minus allocated share, adjusted only by confirmed outgoing and incoming settlements. Confirmed payments do not alter expense totals.
- Settlement optimization is exact for up to 10 nonzero balances and deterministic greedy matching above that threshold.

The shared calculations live in [`src/domain/expense-splitting.ts`](src/domain/expense-splitting.ts), [`src/domain/ledger-money.ts`](src/domain/ledger-money.ts), [`src/domain/settlement.ts`](src/domain/settlement.ts), and [`src/domain/reporting.ts`](src/domain/reporting.ts). Focused unit tests include uneven splits, currency precision, participation boundaries, brute-force comparisons for small settlement ledgers, reconciliation, and demo settlement confirmation.

## Security and authorization

Supabase session handling and server-side services derive the acting user from the authenticated session. Zod contracts validate mutation payloads; trip membership, role, trip state, and resource relationships are checked by application services and database policies/RPCs. The migrations define RLS and restricted transaction functions. Browser-authenticated mutations use origin checks, private API responses are not shared-cacheable, and demo actions stay in the local adapter. Local private environment files are ignored by Git.

A targeted Phase 7 source security review reported no confirmed vulnerabilities. This does not replace owner-run database fixture tests or authenticated, separate-account acceptance checks.

## Requirement-to-implementation

| Mandatory requirement | Implemented functionality | Source files / modules | Status |
|---|---|---|---|
| Accounts, trips, roles, membership and invitations | Authenticated workspace, profiles, trip creation, admin/member roles, participation dates, invitations and join flow | `src/server/session.ts`, `src/server/trip-service.ts`, `src/app/api/v1/[...path]/route.ts`, `src/components/account/`, `supabase/migrations/20261208090000_auth_trips.sql`, `supabase/migrations/20261208130000_trip_crew.sql` | Implemented; production auth readiness is owner-reported; Phase 7 did not repeat two-account testing |
| Shared dashboard and trip route | Trip overview, stop/segment/activity planning, six travel modes, external Maps links, planned costs, route reordering and trip-scoped refresh | `src/app/(workspace)/trips/[tripId]/overview/page.tsx`, `src/components/itinerary/itinerary-board.tsx`, `src/components/itinerary/route-ribbon.tsx`, `src/server/itinerary-service.ts`, `src/contracts/itinerary.ts`, `supabase/migrations/20261208140000_trip_itinerary.sql` | Implemented; unit coverage includes route-order helpers; live collaboration not retested in Phase 7 |
| Expense ledger and split rules | Equal/exact allocations, eligibility, planned costs, linked actual payments, versioned edits, voids and balances | `src/domain/expense-splitting.ts`, `src/domain/ledger-money.ts`, `src/server/expense-service.ts`, `src/contracts/expenses.ts`, `supabase/migrations/20261208150000_trip_ledger.sql`, `tests/unit/expense-splitting.test.ts` | Implemented; core arithmetic and validation covered by unit tests |
| Analytics and currency display | Group/personal reports, category/day/member breakdowns, estimates versus actuals, and labelled FX presentation | `src/domain/reporting.ts`, `src/server/reporting-service.ts`, `src/components/reporting/analytics-report.tsx`, `src/components/reporting/report-charts.tsx`, `supabase/migrations/20261208160000_analytics_settlement.sql`, `tests/unit/reporting.test.ts` | Implemented; calculation and fallback cases covered by unit tests |
| Preferred display currency and FX | Profile currency preference and presentation-only Frankfurter conversion with labelled source/date and fallback | `src/app/(workspace)/profile/page.tsx`, `src/server/reporting-service.ts`, `src/domain/reporting.ts`, `src/contracts/reporting.ts`, `tests/unit/reporting.test.ts` | Implemented; conversion precision and unavailable/stale-rate cases covered by unit tests |
| Settlements before, during, and after travel | Exact/greedy suggestions, stale-snapshot checks, payer/recipient states, confirmation-only balance updates | `src/domain/settlement.ts`, `src/components/reporting/settlement-board.tsx`, `src/contracts/reporting.ts`, `supabase/migrations/20261208160000_analytics_settlement.sql`, `supabase/migrations/20261208161000_trip_start_participation.sql`, `supabase/migrations/20261208162000_early_settlement.sql`, `tests/unit/settlement.test.ts` | Implemented; optimizer and state behavior have unit coverage; database fixture not run in Phase 7 |
| Polls and activity history | One changeable vote per member, poll close rules, aggregated results, trip activity feed | `src/components/polls/poll-board.tsx`, `src/contracts/polls.ts`, `src/components/activity/activity-list.tsx`, `src/server/collaboration-service.ts`, `supabase/migrations/20261208163000_polls_activity.sql`, `tests/unit/demo.test.ts` | Implemented; demo vote rules and shared option limit covered by unit tests; authenticated poll fixture not run in this sprint |
| Isolated interactive demo | Session-scoped synthetic clone, simulated member perspective, reset/exit and local financial/poll actions | `src/demo/trip.ts`, `src/demo/service.ts`, `src/components/demo/demo-workspace.tsx`, `tests/unit/demo.test.ts` | Implemented; session isolation and no-network financial writes tested |
| Responsive, keyboard-accessible core experience | Responsive workspace, labeled controls, visible focus, keyboard route controls and mobile quick expense entry | `src/app/globals.css`, `src/components/account/workspace.tsx`, `src/components/itinerary/itinerary-board.tsx`, `src/components/expenses/expense-entry.tsx`, `tests/e2e/reference.spec.ts` | Implemented; automated responsive cases exist; owner should complete visual/real-device review |

## Known limitations

- The demo intentionally does not expose every authenticated feature: full itinerary reordering, historical expense editing, and the complete analytics filter set are outside its surface. Demo member identities are simulated.
- Settlement tracking records user-reported external payments; there is no payment gateway.
- This sprint ran axe checks on public pages and the demo only. Authenticated workspace pages, independent two-account behavior, actual-phone rendering, database fixtures, and production behavior remain owner-side acceptance tasks. The production build and remote database operations were not run. See [`docs/PROGRESS.md`](docs/PROGRESS.md) for exact results and setup status.
- The production URL and production auth readiness above are owner-reported, not independently verified by this review.

## Future improvements (not implemented)

The project deliberately excludes the V2 backlog, including offline financial sync, receipt OCR, payment processing, embedded maps, AI itinerary generation, contact imports, and PWA functionality.
