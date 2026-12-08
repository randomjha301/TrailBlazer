# TrailBlazer

TrailBlazer brings a group’s itinerary and shared expenses into one workspace. Phase 1 is a local UI reference built from a synthetic trip. The overview and expense review use sample values. Opening or reviewing an expense has no effect on the sample trip.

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
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
```

To use installed Chrome with Playwright, set `$env:PLAYWRIGHT_CHROMIUM_CHANNEL = "chrome"` before running the E2E command. Playwright writes screenshots under `test-results/`. See [implementation status](docs/PROGRESS.md) for recorded outcomes.

The production build also supports `npm.cmd run build -- --webpack` on environments where Turbopack workers cannot connect over loopback.

## Structure

- `src/app/` contains App Router pages, the root layout and light theme tokens.
- `src/components/` contains the application shell, trip cover, route ribbon and expense sheet.
- `tests/unit/` and `tests/e2e/` contain the reference arithmetic and browser tests.

Phase 1 starts without environment variables. When Phase 2 is approved, use [the owner setup guide](docs/OWNER_SETUP.md) to configure Supabase development values in ignored `.env.local`.
