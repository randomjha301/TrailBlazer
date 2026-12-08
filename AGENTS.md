# AGENTS.md — TrailBlazer V1

## Mission and authority
Build the approved TrailBlazer responsive web SaaS, not a native app or AI itinerary generator. The founder reviews each phase. Read `docs/PRODUCT_SPEC.md`, `docs/DEVELOPMENT_PLAN.md`, and `docs/PROGRESS.md` first; read only relevant portions of `docs/DATABASE_AND_USER_FLOW.md`, `docs/API_CONTRACTS.md`, `docs/UI_SPEC.md` and `docs/OWNER_SETUP.md` for the current phase. `docs/V2_BACKLOG.md` is a strict exclusion list, not an implementation task. These current files supersede prior versioned plans. If requirements conflict, ask owner before changing scope; do not silently choose. Approved UI personality is Playful Social, light only. Use Next.js App Router, TypeScript, Tailwind, customized shadcn/ui, Supabase Auth/Postgres/RLS/Realtime, Zod, Recharts, Vitest/Playwright, Vercel. Use one package manager (npm) and lockfile. No extra backend or new dependency without a clear need.

## Review gate — mandatory
- On first turn inspect repo/git status, docs and existing tools. Report what is present, ask owner for status of any relevant owner setup items in OWNER_SETUP; do not start a dependent action until confirmed. Never ask for secrets in chat. If unrelated, continue safe independent work in current phase only.
- Work on exactly one explicitly authorized phase (initial prompt authorizes Phase 1 local scaffold only); do not launch later phases, parallel full-product agents, install unrelated integrations or alter architecture. Split current phase into bounded tasks. Stop if blocked, report the blocker and next safe step; no fake success. Do not interpret an approval of visual design as approval to skip phase review.
- Before ending phase: run applicable tests, typecheck, lint and build; inspect desktop/mobile screenshots for UI work; review diff for secrets, bugs and scope; update PROGRESS.md with actual commands/results, unresolved issues, paths and setup status (never secrets). Provide manual review steps and localhost/preview URL only if actually verified. Stop and await explicit `Approve Phase N; proceed to Phase N+1`. If feedback arrives, fix only that phase then stop again.
- Do not push, deploy, merge, apply remote migrations or change account settings without owner approval. Work on reviewed development/feature branch; no destructive git actions, force push, reset of user changes, or destructive migrations. Owner controls production merge and deployment. Commit only with approval. Keep working tree changes reviewable.

## Architecture and integrity
- Shared domain/service layer for real and demo adapters; server-authoritative validated writes. Actor from verified session, membership/role/trip state and same-trip IDs checked in backend and RLS/restricted RPCs. No service role or secrets in browser, logs, repository or screenshots. No direct client writes bypassing rules. Use fixed search_path and least-privilege SQL grants. User scoped reads; no private public caching. CSRF/origin checks on cookie-auth mutations. Migrations versioned; avoid irreversible changes.
- Canonical integer minor units with per-currency precision; validate safe integer limits; deterministic equal remainder allocation; exact shares sum; dates in trip timezone; persisted splits never silently change when memberships change. Planned costs separate from paid ledger. Settlement is not spending. Use a common locking protocol (trip then child rows), atomic writes, optimistic versions, idempotency and stale snapshot closure protection. Route spaced BIGINT positions, archive old segments; no financial deletion. Exact minimum transfers <=10 nonzero balances (pruned memoized search), greedy beyond. Test both. FX only presentation; Frankfurter server cache, stale labelled, no fake rates. No LLM money math.
- Demo sessionStorage clone per launch, role perspective switch only in demo, never real writes. Clearly labelled. Two real authenticated accounts must separately prove collaboration/security. Realtime invalidates/refetches authoritative state with refresh fallback. No payment gateway, maps SDK, dynamic images, offline sync, cartoons, dark mode or agentic features. Only external Maps URLs, static/gradient covers. PWA optional only after explicit approval.

## Frontend quality
Use UI_SPEC design tokens, custom RouteRibbon, TripCover, QuickExpenseSheet, accessible shell and reusable components. Establish two reference screens before mass page development. No fake testimonials, placeholder data masquerading as live, dead buttons or generic copied template. Meaningful loading/empty/error/permission/conflict states; preserve input on failure. Responsive at 360/390/768/1024/1440, keyboard accessible, visible focus, reduced motion, mobile quick expense. Real visual verification via screenshots; record when unavailable. All amounts formatted consistently, original accounting currency on financial writes/settlement.

## Engineering discipline
- Use terminal commands, official CLIs and bundled Playwright Chromium in headless mode for routine development. Do not use Computer Use or control the owner's browser, mouse or keyboard. Verify localhost over HTTP before running screenshots. Use the Supabase CLI for future migrations after target and write approval. Provide the owner with exact commands for steps requiring installation, authentication, network access or elevated permissions.
Keep functions small and typed; no broad `any`, duplicate business logic or unrelated refactors. Add unit tests with each domain feature and integration tests for RLS/transactions. Keep README, `.env.example`, setup and architecture notes current. Never include secrets or real personal data in fixtures. Use deterministic tests and clearly labelled synthetic demo data. Do not claim tests passed unless actually run; report blocked tests separately. Deliver public URL, GitHub code/README and required evaluation tests before optional polish. Deadline 8 Dec 2026 18:00 IST; protect buffer and report scope/time risks to owner rather than silently removing approved features.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
## Execution Environment and Resource Efficiency

### Computer Use restrictions

- Do not use Computer Use, mouse control, keyboard control or my personal browser for routine development.
- Do not interact with Chrome or other desktop applications without explicit permission.
- Prefer terminal commands, file operations, official CLIs and direct programmatic interfaces.
- The user must remain able to use the computer normally while development is running.

### Database operations

- Use the Supabase CLI for remote database migrations.
- Verify the target project and migration history before applying migrations.
- Check whether any migrations were previously applied through the dashboard.
- Never blindly reapply migrations or modify migration history.
- Use migration dry runs before approved remote writes.
- Preserve the existing requirement for explicit approval of remote migrations.
- Never reset a remote database.

### Browser testing

- Use Playwright with headless Chromium.
- Do not open or control the user's personal browser.
- Use isolated browser contexts for authenticated tests.
- Verify local server connectivity before attempting browser tests.
- Use a reusable Playwright configuration for desktop and mobile screenshots.
- Save screenshots under artifacts/screenshots/.


### Resource and token efficiency

- Do not repeatedly retry an unchanged failing operation.
- After a failure, inspect the cause before retrying.
- Avoid unnecessary browser screenshots and visual tool calls.
- Reuse existing installations, test scripts and configurations.
- Read only specification documents relevant to the current task.
- Keep progress reports concise.
- If blocked by environment permissions, provide the exact command for the user to execute.
- Record unresolved environment issues in docs/PROGRESS.md.

All previous phase approval, security, product scope and V2 exclusion rules remain applicable.