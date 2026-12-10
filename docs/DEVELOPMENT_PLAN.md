# TrailBlazer — phased delivery and directory structure

## Review protocol
Only one phase at a time. Phase 1 is authorized by START_CODEX_PROMPT; each subsequent phase requires explicit owner approval. Work in bounded vertical slices with tests. Check relevant OWNER_SETUP items before relying on external accounts; owner is setting up infrastructure concurrently. Local review first, then Vercel preview after approved push. Do not deploy from an empty repository. No production writes/migrations/pushes without owner approval. Do not implement V2_BACKLOG; optional PWA only after explicit approval at end. If deadline threatens, inform owner; do not silently omit mandatory features or claim completion. Use existing docs as scope authority. Phase estimates are not guarantees.

| Phase | Work in this phase only | Dependencies / review gate |
|---|---|---|
| 1. Foundation + visual reference | Inspect repo, scaffold Next.js TS/npm, Tailwind/shadcn tokens, lint/test tooling, folder structure, env example, app shell, landing and two visual reference screens (trip overview and mobile quick expense) using explicitly labelled fixture only; no real feature claims | Node/npm/Git available; no Supabase needed for local shell. Verify localhost, type/lint/build, screenshots 1440 and 390, owner approves visual direction. |
| 2. Auth + trips + early deploy | Supabase migrations for profiles/trips/members/invites and initial route entities; auth/session/onboarding, trip creation, roles, link join, username/QR invitation, My Trips and settings shell; test RLS and two accounts; import Vercel preview only after owner setup | Owner confirms Supabase/Google OAuth/local env, repo and Vercel; confirm migration target explicitly. Test real auth, private isolation, invite, shared data and preview callback. |
| 3. Itinerary + collaboration foundation | Stops, segments, activities, dates, spaced ordering transactions, optimistic versions, route ribbon, external Google Maps links, activity logging and realtime/refetch foundation | Phase 2 approved; migration permission; verify concurrent edits/same-gap insertion, segment preservation/archival, times and keyboard/mobile editing. |
| 4. Ledger + dashboard | Planned costs/shares, actual expenses, optional links, equal/exact splits, fixed costs, eligibility, idempotency, minor units, personal balances, budget/overview and quick expense | Verify rounding, late/early, partial, payer in/out, admin overrides, stale and retry behavior; same-trip RLS, two devices; planned/actual reconcile. |
| 5. Analytics + settlement + currency | All approved charts/group and personal analytics; FX caching and formatting; exact/greedy optimization, preview fingerprint, closure transaction and confirmation/reject states | Verify all ledger invariants, brute-force small optimization checks, greedy fallback, close race, stale rate fallback, chart mobile layouts and drilldown. |
| 6. Polls + demo + UX finish | Polls and votes, activity feed, complete missing approved page states, isolated sessionStorage demo shared services and member switching, reset/exit; responsive polish | Test demo independent sessions/no production writes; real auth still works; finish approved design and all V1 functionality, no new features. |
| 7. Final acceptance and submission | Full regression, production build, actual phone test, README/screenshots, .env.example, edge cases and security checks, optional video, final approved production deploy | Owner checks OAuth production callback, env scope and public link; test incognito and two accounts, verify public repo/code link, disclose blockers. Optional PWA only if owner explicitly approves after V1. |

The official problem statement's required features must take priority over visual polish. If Phase 2 preview isn't ready, continue approved local implementation where possible, but do not mark deployment/auth tested until real checks pass. Do not use remote production database as test fixture; prefer separate development project/local DB. If only one Supabase project is available, obtain owner approval for a deliberate test-only environment before any migrations/test writes; do not mix test and production data.

## Proposed repository structure
Create folders when required by the active phase, not empty scaffolding for every possible future feature. Route groups in parentheses do not change URLs. Exact internals may be adjusted to match installed framework version, with owner approval for architectural changes.

```text
TrailBlazer/
├── AGENTS.md                       # persistent agent rules
├── START_CODEX_PROMPT.md           # initial prompt for owner
├── README.md                       # generated/maintained by Codex
├── .gitignore
├── .env.example                    # names only, no secrets
├── .env.local                      # owner creates; ignored
├── package.json / package-lock.json
├── next.config.ts / tsconfig.json / eslint.config.*
├── docs/
│   ├── PRODUCT_SPEC.md
│   ├── DATABASE_AND_USER_FLOW.md
│   ├── UI_SPEC.md
│   ├── API_CONTRACTS.md
│   ├── DEVELOPMENT_PLAN.md
│   ├── OWNER_SETUP.md
│   ├── PROGRESS.md
│   ├── V2_BACKLOG.md
│   └── ASSETS.md                   # created when licensed assets used
├── public/
│   └── covers/                     # optional licensed static images
├── src/
│   ├── app/
│   │   ├── layout.tsx / globals.css
│   │   ├── (public)/               # /, /login, /join/[token], /demo
│   │   ├── (workspace)/            # /onboarding, /profile, /invitations, /balances
│   │   │   └── trips/
│   │   │       ├── page.tsx / new/page.tsx
│   │   │       └── [tripId]/        # shared trip layout
│   │   │           ├── overview/ / itinerary/ / expenses/
│   │   │           ├── members/ / analytics/ / settlement/
│   │   │           └── polls/ / activity/ / settings/
│   │   ├── auth/callback/route.ts
│   │   └── api/v1/                 # route handlers matching API_CONTRACTS
│   ├── components/
│   │   ├── ui/ / layout/ / shared/
│   │   ├── trips/ / itinerary/ / expenses/ / members/
│   │   └── analytics/ / settlement/ / polls/ / demo/
│   ├── contracts/                  # Zod and shared inferred types
│   ├── domain/                     # pure money, split, eligibility, route, settlement, analytics
│   ├── services/                   # interface + real HTTP/server and demo adapters
│   ├── server/                     # auth, permissions, RPC orchestration, FX; server-only
│   ├── lib/                        # Supabase SSR clients, formatting, helpers
│   ├── hooks/                      # data fetch, invalidation, realtime
│   └── demo/                       # deterministic seed, session, storage
├── supabase/
│   ├── migrations/                 # versioned SQL, policies, grants, functions
│   └── seed.sql                    # synthetic dev only if required
└── tests/
    ├── unit/ / integration/ / e2e/
    └── fixtures/                   # synthetic only
```

Use correct Next.js auth proxy/middleware convention for installed version. Route groups are illustrative, create actual files individually. No agents/AI/receipt/map/payment/cartoon folders for V2. `PROGRESS.md` is the only rolling status log; specs are not rewritten by Codex without approval. Keep root free of superseded plans and Word learning materials (those are owner reference only).

## End-of-phase review template
- Phase completed / partial / blocked; approved scope addressed.
- Changed files and decisions; tests run with actual results, tests not run and why.
- UI screenshot paths, localhost and verified preview URL if available.
- Manual review steps (desktop, mobile and relevant account scenarios).
- Remaining risks and owner setup prerequisites for next phase; ask relevant questions only.
- STOP. No next phase until explicitly authorized.
