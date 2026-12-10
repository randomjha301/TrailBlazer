# TrailBlazer — owner setup checklist

You (owner) perform these infrastructure tasks while Codex develops the local foundation. Status is initially UNKNOWN. Codex must ask about relevant completion before relying on it; do not share secrets in chat or commit them. Record only safe statuses/URLs in PROGRESS.md. All dashboard labels may change; use official linked docs.

## A. Local tools and GitHub — before Phase 1
1. Install supported Node.js LTS (https://nodejs.org/), Git (https://git-scm.com/) and VS Code. In PowerShell or terminal run `node -v`, `npm -v`, `git --version`. If PowerShell blocks npm.ps1, use `npm.cmd` or Command Prompt, do not disable system-wide execution policy casually.
2. Create a GitHub repo `TrailBlazer` at https://github.com/new. Private during development if desired; make code accessible to evaluators by submission. Create/clone repo to local folder. Extract handoff files into root (AGENTS.md alongside docs/). If repo already has code, don't overwrite; ask Codex to inspect.
3. Open repo in VS Code, install official Codex extension (https://marketplace.visualstudio.com/items?itemName=openai.chatgpt), sign in with ChatGPT Plus. Use local workspace mode and scoped permissions. Start prompt from root. Review before committing; no secrets. Main = accepted release, development or phase branch for work. If repo initially empty, create initial commit of docs/scaffold when approved.
4. Confirm to agent Node/npm/Git working, repo path and whether branch/remote exist. Do not paste tokens.

## B. Supabase — during Phase 1, needed Phase 2
1. Open https://supabase.com/dashboard and create organization/project(s). Prefer one development project and a separate production project if account limits allow. Select suitable nearby region; store DB password in password manager. No need to manually create 18 tables: Codex writes versioned migrations. Do not run SQL from unknown sources.
2. From project Connect/API Keys, copy Project URL and publishable key. Local `.env.local` in repo root (create after Codex has configured .gitignore or ensure ignored first):
```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```
Use actual values only in local file; `.env.example` contains placeholders. A publishable key is intentionally client-safe with RLS; database password, service/secret key and OAuth client secret are not. No service role required for ordinary application flows. Never commit `.env.local` or credentials. `git check-ignore .env.local` must confirm ignored before commits. If a secret leaks rotate immediately.
3. Confirm dev project ready and env present, without values. Ask Codex to generate migrations, review SQL and confirm target project before applying. Apply with owner-approved Supabase CLI/link/db push or SQL Editor following the agent's exact migration order; track migration history consistently, don't run both methods indiscriminately. Dev first, verify policies/functions. Production migrations only after review. Never allow destructive reset of remote data.
4. Enable Realtime on only required tables/publication after migrations if needed, with permission tests; agent should identify exact tables. Use separate test accounts/trips. Do not mark RLS or concurrency tested until actual checks run.
Official: https://supabase.com/docs/guides/auth/quickstarts/nextjs ; https://supabase.com/docs/guides/deployment/database-migrations

## C. Google OAuth — during Phase 1, needed Phase 2
1. Open https://console.cloud.google.com/ ; create/select project. Open Google Auth Platform, configure Branding (TrailBlazer, support and developer email), Audience (External for public evaluators), Data Access minimal identity scopes (openid/email/profile), Clients -> Create OAuth client -> Web application. If in Testing status add your two real Google test accounts. To let evaluators sign in, publish/allow required audience before submission and follow any Google verification requirements; don't assume testing mode permits strangers.
2. In Supabase Authentication -> Providers -> Google copy the callback URL shown, typically `https://PROJECT_REF.supabase.co/auth/v1/callback`. Add EXACT URL under Google Authorized redirect URIs. For separate dev/prod Supabase projects add both exact callbacks (or separate clients). Add authorized JS origins only if the flow/configuration requires them (local and actual deployed origin); no wildcards. Distinguish provider callback (Supabase) from application callback (Next.js).
3. Copy Google OAuth client ID and secret to Supabase Google provider configuration; enable/save. Store secret in provider dashboard, NOT in client env or repo. Supabase Authentication -> URL Configuration: Site URL initially localhost for dev, production canonical URL for prod once available; add `http://localhost:3000/auth/callback` for dev and exact actual Vercel preview/prod `/auth/callback` URLs as applicable. Avoid unrestricted wildcard callbacks; stable preview branch domain can simplify. Codex owns callback code and safe internal redirect validation.
4. Confirm Google provider configured, allowed test accounts and callback URL status. Test two separate accounts in browser profiles/incognito once app auth code exists. Verify unauthorized user denied private data. If consent/test restrictions prevent evaluation, fix before submission.
Official: https://supabase.com/docs/guides/auth/social-sign-in/auth-google ; https://supabase.com/docs/guides/auth/redirect-urls

## D. Vercel — set up account during Phase 1; deploy after scaffold exists
1. Open https://vercel.com/ and sign up/sign in with GitHub. Authorize only TrailBlazer repo if possible. After Codex scaffold runs/builds and you approve push, Add New Project -> Import Git repo; Next.js framework preset, root repository, npm build default. Do not deploy empty docs-only repo expecting app.
2. Project Settings -> Environment Variables: add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in appropriate environments. Preview/development -> dev Supabase, Production -> prod Supabase if separate. If only one project, explicitly agree on test data isolation with agent. Never add DB password/service role to NEXT_PUBLIC. Verify current hosting plan suits use and limits. Preview URL may have access protection; production evaluator URL must work in incognito.
3. Deploy skeleton/preview once owner approves. Copy actual preview/prod URLs and add exact app callback(s) to Supabase URL Configuration. Redeploy after env changes. Review from laptop and actual phone. Git pushes to approved development branch trigger previews; merge main only after approved tests. Do not expose test admin credentials in README.
4. Final: verify prod env target and apply reviewed prod migrations; check Google external audience, callback, RLS, live demo, phone, separate accounts, public link and repo access. Keep deployment live through evaluation. Update README public URL, setup, features, test results, financial logic and screenshot evidence. Optional video. Submit before 8 Dec 18:00 IST.
Official: https://vercel.com/docs/git ; https://vercel.com/docs/deployments/environments ; https://vercel.com/docs/environment-variables

## Owner status to share with Codex (no secrets)
- Node/npm/Git installed and verified: yes/no
- GitHub repo cloned and branch exists: yes/no; safe repo URL if desired
- Supabase dev project created / env file configured: yes/no
- Separate prod project available: yes/no
- Google OAuth provider and dev callback ready: yes/no; test accounts added: yes/no
- Vercel connected / preview URL known: yes/no
- Production env and callback ready: yes/no
- Migration target and permission for current migration: explicit yes/no
- Phase approval: explicit number only after reviewing

Frankfurter is keyless, Google Maps external links need no Maps SDK/key, QR encoding is local, V1 has no payment or image API, no OpenAI API key needed for TrailBlazer itself. Do not set up those V2 services now.
