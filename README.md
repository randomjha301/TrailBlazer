# TrailBlazer

TrailBlazer brings a group’s itinerary and shared expenses into one workspace. The public sample trip uses synthetic data. Sign in with Google from **My trips** to reach the real account and trip workspace.

## Run locally

Requires Node.js 22.12+ and npm. From the repository root in PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the landing page](http://localhost:3000/) and select **Explore sample trip**, or open [the trip overview](http://localhost:3000/trips/konkan-coast/overview). Open **Add expense**, enter `100` and a description, uncheck Neel, and choose **Review split**. Asha’s share is ₹33.34 and Dev’s and Mira’s shares are ₹33.33 each. **Edit details** returns to the draft. Escape closes the sheet and returns focus to the trigger.

At 390px, review the bottom navigation and the expense sheet. At 1440px, review the sidebar, trip cover, itinerary and money panels. The navigation jumps to sections on the sample overview.

## Checks

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

To verify the production build, run `npm.cmd run start -- --hostname 127.0.0.1 --port 3100` in one terminal. In another PowerShell window:

```powershell
curl.exe --noproxy "*" -sS -o NUL -w "%{http_code}\n" http://127.0.0.1:3100/
$env:PLAYWRIGHT_BASE_URL = "http://127.0.0.1:3100"
npm.cmd run test:e2e
```

Run Playwright after the HTTP check returns `200`. Playwright also checks HTTP before opening bundled headless Chromium. For screenshots alone, use `npm.cmd run test:screenshots`. Captures go to `artifacts/screenshots/`. If the Chromium executable is missing, install it once:

```powershell
npm.cmd exec -- playwright install chromium
```

See [implementation status](docs/PROGRESS.md) for recorded outcomes.

The production build also supports `npm.cmd run build -- --webpack` on environments where Turbopack workers cannot connect over loopback.

## Phase 2 setup and review

1. Configure the development project URL and publishable key in ignored `.env.local`, using the variable names in [.env.example](.env.example). In Supabase Auth, allow `http://localhost:3000/auth/callback` and the exact preview app callback for the selected deployment. Configure the Supabase provider callback separately in Google OAuth. The hosted app origin is `https://trailblazer-eta.vercel.app`; use the exact URL for the environment under review.
2. The three Phase 2 [migrations](supabase/migrations) are already recorded on the shared TrailBlazer project. On the confirmed linked project, check history with `npm.cmd exec -- supabase migration list --linked`. For future migrations, review `npm.cmd exec -- supabase db push --linked --dry-run`, then run `npm.cmd exec -- supabase db push --linked` after owner approval.
3. Run the [rollback-only SQL test](supabase/tests/auth_trips.sql) on that development database. It checks atomic trip creation, duplicate retries, nonmember isolation, membership access, direct write denial and invite revocation.
4. When the owner approves a live smoke test, use two independent browser profiles to sign in with separate Google accounts and complete both profiles. This creates real auth users and trip data in the shared database. Create a trip with the first account and check its route and member list. Confirm the second account cannot open the overview before joining.
5. Send a username invitation, accept it from the second account, then verify the roster and that the second account cannot edit settings. In a separate trip, create an invitation, copy its code, and enter it from **My trips** or **Invitations** on the second account. Verify the link and QR open the same trip. After joining, revisit the invitation and verify **Already joined the trip** and **Open trip**. Revoke the invitation and verify a nonmember cannot preview it. Keep invitation links and codes out of screenshots and logs.

The open invitation URL is returned when a link is created. Its hash is stored in the database. If the response is lost, revoke that invitation and generate a fresh link.

## Phase 3 itinerary review

Use a dedicated test database for the itinerary migration and rollback-only fixture. With the approved development project linked, inspect the plan using `npm.cmd exec -- supabase migration list --remote` and `npm.cmd exec -- supabase db push --remote --dry-run`. Apply the approved migration before deploying this revision. It adds the activity records, itinerary transactions, and trip-scoped change signal.

For a migrated local Supabase stack, run `npm.cmd exec -- supabase db query --file supabase/tests/trip_itinerary.sql`. Run `npm.cmd run test:e2e -- itinerary-access.spec.ts` against a reachable local app to verify anonymous denial. In two separate authenticated sessions, open the same trip, insert a stop and edit a segment, and check that the second session refreshes. Test simultaneous edits to one stop, independent edits to two stops, and read-only access after participation ends.

## Phase 4 ledger review

The shared TrailBlazer Supabase project serves both development and production. From the repository root, use an authenticated CLI to confirm the linked target, migration history, schema and dry run.

```powershell
npx.cmd --no-install supabase migration list --remote
npx.cmd --no-install supabase db query --remote --read-only "select to_regprocedure('public.trip_itinerary(uuid)') as itinerary_rpc, to_regclass('public.expenses') as expenses, to_regclass('public.planned_costs') as planned_costs, to_regprocedure('public.trip_financials(uuid)') as financial_rpc"
npx.cmd --no-install supabase db push --remote --dry-run --skip-vault
```

Before the first Phase 4 migration, expect the itinerary RPC to be present, the ledger relations and financial RPC to be absent, and only `20261208150000_trip_ledger.sql` in the push plan. Resolve discrepancies with the owner before any write. After the owner approves that exact migration, apply with `npx.cmd --no-install supabase db push --remote --skip-vault`. In a separately approved fixture run, execute the complete [rollback-only ledger test](supabase/tests/trip_ledger.sql) with `npx.cmd --no-install supabase db query --remote --file supabase/tests/trip_ledger.sql`.

In the app, add an estimate from a stop or travel leg and record two payments against it. Check planned and recorded totals in **Expenses**, budget and balances in **Overview**, and the second account's live updates. At 360–390 px, use the floating **Add expense** button, compare the split preview with the recorded shares, and check that the filter controls and mobile ledger cards fit and remain usable. Sign in as a member to verify that another creator's expense has no edit or void action. Use only a designated review trip for manual entries on the shared project.

## Phase 5 analytics and settlement review

Run the production build and migration from an authenticated PowerShell session in the repository root.

```powershell
npm.cmd run build
npx.cmd --no-install supabase migration list --remote
npx.cmd --no-install supabase db query --remote --read-only "select to_regclass('public.settlements') as settlements, to_regprocedure('public.trip_analytics(uuid,text)') as analytics_rpc"
npx.cmd --no-install supabase db push --remote --dry-run --skip-vault
```

Confirm the target is TrailBlazer. The dry run should list any pending Phase 5 migrations in order: `20261208160000_analytics_settlement.sql`, `20261208161000_trip_start_participation.sql`, and `20261208162000_early_settlement.sql`. Expect the settlements table and analytics RPC to be absent if the first migration is pending, and present if it is already applied. Once approved, apply the pending migrations before deploying the app.

```powershell
npx.cmd --no-install supabase db push --remote --skip-vault
```

Run the complete [rollback-only reporting and settlement fixture](supabase/tests/analytics_settlement.sql) on the approved target.

```powershell
npx.cmd --no-install supabase db query --remote --file .\supabase\tests\analytics_settlement.sql
npx.cmd --no-install supabase db query --remote --file .\supabase\tests\early_settlement.sql
```

- Open **Analytics** on desktop and mobile. Compare group totals with the active ledger, switch to **My expenses**, and follow a category or date into its filtered ledger entries. Confirm reports include zero days and label actual costs before or after the trip.
- Set a different preferred currency in **Profile**. Check the rate source and publication date. Expense and transfer amounts stay in trip currency, with converted values labeled as approximations.
- With two accounts on a designated review trip, open **Settlement** as admin. Record or edit an expense in the other session and verify a stale close is rejected. Close using the current preview, mark payment as the debtor, then reject and confirm as the recipient. Check that spend stays constant and the trip completes after the final confirmation.
- Check **Members** before starting a future-dated trip. The admin can correct their participation start to when they actually joined. On an already-running trip, the admin can correct their own future start to restore expense entry.
- Add a recorded expense while the trip is in planning. In **Settlement**, mark the suggested payment as paid using the debtor account. Confirm receipt as the recipient and check that the trip remains in planning while its outstanding balance falls. Repeat while the trip is running. Confirm or reject early payments before closure. Final settlement carries forward the amounts already confirmed.

## Phase 6 demo, polls and activity review

Open **Try the interactive demo** on the home or sign-in page. Edit a stop, add an activity, record an expense, and refresh the tab to check that the edits and selected traveler persist. In **Settlement**, switch to a suggested payer to mark a payment and switch to the recipient to confirm. Try changing a poll vote, switch to the early leaver to check read-only expense access, and open another fresh demo to verify isolation. **Reset demo** restores the sample, and **Exit demo** clears the tab's session.

For authenticated polls and activity, verify the linked Supabase project and review the pending migrations before running the production build.

```powershell
npx.cmd --no-install supabase migration list --remote
npx.cmd --no-install supabase db push --remote --dry-run --skip-vault
```

With Phase 5 already applied, the pending migration should be `20261208163000_polls_activity.sql`. After approval, apply the pending migration and build.

```powershell
npx.cmd --no-install supabase db push --remote --skip-vault
npm.cmd run build
```

On the approved SQL test target, execute the rollback-only [poll and activity fixture](supabase/tests/polls_activity.sql).

```powershell
npx.cmd --no-install supabase db query --remote --file .\supabase\tests\polls_activity.sql
```

With two authenticated accounts, create a poll, vote from both accounts, change one vote, then close the poll as its creator or an admin. Check that a nonmember receives no poll or activity data and that the **Activity** page shows the poll, itinerary, expense, membership, and settlement events already logged on the trip.

## Structure

- `src/app/` contains App Router pages, the root layout and light theme tokens.
- `src/components/` contains the application shell, trip cover, route ribbon and expense sheet.
- `tests/unit/` and `tests/e2e/` contain the reference arithmetic and browser tests.

The public sample starts without environment variables. The [owner setup guide](docs/OWNER_SETUP.md) covers provider and hosting setup.
