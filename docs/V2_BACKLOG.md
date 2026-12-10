# TrailBlazer — V2 product backlog

Status: separate future-version scope, reviewed 7 December 2026. Do not implement these features as part of the V1 hackathon delivery unless the founder explicitly changes scope. V1 remains a user-controlled responsive collaborative travel workspace.

## Confirmed V2 backlog

| Feature | Purpose | Dependencies / acceptance considerations |
|---|---|---|
| Mobile contact selection | Invite a phone contact directly | Browser capability and explicit permission; preserve share-link/username/QR fallback. |
| Shared trip checklist | Assign preparation tasks, due dates and completion | Trip memberships, permissions, activity log. |
| Receipt photo attachments | Attach proof of an expense | Private object storage, file limits, signed access URLs. |
| Booking document vault | Store hotel confirmations, tickets and related files | Private storage, authorized access, retention controls. |
| Interactive map integration | Map itinerary stops and travel segments | Geocoding, provider attribution, usage limits, key restrictions; user-entered route still works without maps. |
| Route recommendations | Compare routes based on cost, duration, transfers, comfort and user preferences | Reliable routing/schedule sources; distinguish estimates from confirmed schedules; never silently modify itinerary. |
| Accommodation / location recommendations | Suggest suitable neighborhoods or places to stay based on the itinerary and budget | Place data, trip context, availability caveats, sources, user approval. |
| Dynamic destination pictures | Display actual destination photography on stop and trip cards | Place identity, image license/attribution, caching rules, fallback covers. |
| Payment integration | Enable real settlement payments where supported | Evaluate peer-to-peer payment rails and provider eligibility, compliance, verified webhooks, idempotency, reconciliation, refunds/failures; no assumption a merchant gateway supports transfers between friends. |
| Offline expense entry and sync | Record expenses without connectivity | Local queue, request IDs, retry handling, stale membership/version conflict checks; no silent duplicates. |
| OCR receipt scanning | Extract title, date, amount and category from receipts | Receipt attachments, user review, privacy and extraction accuracy; deterministic ledger validation. |
| Agentic travel assistant | Assist with the existing trip rather than replacing user decisions | Typed authorized domain tools, grounding in trip data, user confirmation for consequential changes, deterministic financial calculations. |
| Custom cartoon illustration system and mascot | Original, consistent character art for onboarding, empty states, trip milestones and future agent | Define illustration style and licensing; keep assets lightweight, accessible and decorative; no inconsistent stock cartoons in V1. |
| Basic PWA installation | Home-screen installation, standalone experience | Deferred only if not implemented as optional V1 polish; manifest/icons/HTTPS. |

## Suggested V2 implementation sequence (not yet approved)

1. Complete core V1 and fix reliability issues. Installability if still absent; checklist and private receipt/document storage.
2. Geocoding and map display, then destination photos and location/route recommendation services. Retain graceful fallbacks.
3. Offline expense synchronization and OCR after stable ledger and attachment interfaces exist.
4. Agentic assistant over typed, permission-checked services. Begin with read-only suggestions and explicit confirmation for writes.
5. Payment integration only after provider feasibility, compliance and reconciliation design are validated; can be an independent workstream.

## Approved V1 exclusions from this backlog

- Open locations in Google Maps using external URLs; no embedded map or routing API.
- Deterministic gradient or appropriately licensed static covers; dynamic destination photography remains V2.
- Light-only Playful Social design; custom cartoons remain V2.
- Basic PWA installability is optional after required functionality, testing and public deployment; otherwise deferred to V2.

## Other ideas not approved (do not assume part of V2)

Guest members in real trips, repeated leave/rejoin intervals, push notifications, actual multi-original-currency expense entry, external booking and ticket purchase, and broader social networking. These require a separate product decision.

## V2 invariants

Maintain one shared ledger, one responsive web app, role-based access, exact currency minor-unit calculations and auditable actions. External APIs and the agent must never be the source of truth for monetary amounts. V2 failure must not disable manual V1 workflows. No agent performs consequential shared mutations or payment operations without explicit authorization.

## Handoff rule
Do not implement backlog features, dependencies, screens, database tables, integrations or placeholder buttons in V1. Basic PWA only with explicit owner approval after acceptance tests.
