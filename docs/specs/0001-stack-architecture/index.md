# 0001. Stack and architecture for Trip Album

**Date**: 2026-11-30
**Status**: Accepted

## Summary

> Update 2026-12-20: spec [0022](../0022-album-photo-sync/index.md) changes the photo rows below. Dexie stays the working copy on the phone, and photos now also back up to your own account (R2 files plus MongoDB records, private to the owner, 3 GB each). Where this spec says photos "stay only on the device" or that no server code path touches them, read it as "saved on the device first, backed up to the owner's account only".

Trip Album is one TypeScript project: a React app that installs on your phone (a PWA, progressive web app) plus a small Hono API (the server code) that runs as a Vercel Function. Shared trip data lives in MongoDB Atlas, sign in is handled by Better Auth inside the API, and ticket files go to Cloudflare R2 (file storage). Photos never leave your device; they live in the browser's own database (IndexedDB, through Dexie). It keeps everything on free tiers with as few moving parts as possible, so you can build it alone and keep it running without effort.

## Rationale

Reasoning, the premise note about MongoDB, and the options compared: see [rationale.md](rationale.md).

## Decision

**Chosen option**: Option 1: React SPA + Hono API on Vercel + MongoDB Atlas + Better Auth + Cloudflare R2.

Build Trip Album as a single repo monolith: a Vite React single page app and one Hono API, deployed together on Vercel, with MongoDB Atlas for shared data, Better Auth for sign in, R2 for attachments, and Dexie for on device photos.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`) · `mongodb-connection` (`mongodb/agent-skills`, `.claude/skills/mongodb-connection/`) · `mongodb-query-optimizer` (`mongodb/agent-skills`, `.claude/skills/mongodb-query-optimizer/`)

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Architecture | Monolith in one repo: SPA + one API function | One person, small scale; one deploy, one place to debug. |
| Language | TypeScript, `strict` mode | One language front to back; types shared through Zod. |
| Package manager | pnpm | Fast and strict; supported by Vercel. |
| Frontend framework | React + Vite (single page app) | Runs fully in the browser, best fit for offline use and PWA tooling. |
| Routing | TanStack Router, file based routes | Typed routes and params, pairs with TanStack Query loaders. |
| Server data and offline cache | TanStack Query, with the cache saved to IndexedDB and offline edits queued as paused mutations | Trips open with no signal; queued edits replay on reconnect (detailed in the offline spec, #11). |
| UI | Tailwind CSS + shadcn/ui (Radix based), themes via CSS variables, dark mode by a `dark` class | Accessible components you own; light and dark come easily. |
| Forms and validation | React Hook Form + Zod | Same Zod schemas validate forms and API requests. |
| Shared contracts | Zod schemas and inferred types in `shared/` | Types written once, used by app and API. |
| PWA | vite-plugin-pwa (Workbox), `generateSW` strategy, prompt to update | Generates the manifest and the service worker (the background script that caches the app). |
| On device photos | Dexie (IndexedDB) storing photo Blobs plus details; `navigator.storage.persist()` requested | Photos stay only on the device; easy "photos for day 3" queries. |
| API | Hono on Vercel Functions, Node.js runtime, one entry `api/index.ts` with all `/api/*` paths rewritten to it | Small, typed RPC client (`hc<AppType>`) for the app; Node runtime because the MongoDB driver needs it. |
| Primary database | MongoDB Atlas free tier (M0, 512 MB), official `mongodb` Node driver | Your choice; see the premise note in rationale.md. |
| Database access | Native driver with typed collections; Zod validates at the API boundary; indexes created by an idempotent script (`pnpm db:indexes`) | No ORM layer; schemas are shared with the app. |
| Record IDs | Client generated UUIDv7 strings as `_id` for all user created records | Records created offline already have their final ID; time ordered. |
| Auth | Better Auth inside the Hono API, MongoDB adapter, email + password and Google sign in, cookie sessions | No external auth vendor; users and sessions live in your MongoDB. |
| File storage | Cloudflare R2, one bucket, presigned URLs (short lived signed links) from the API via the S3 compatible SDK | Files never pass through the function; 10 GB free, no download fees. |
| Notifications | In app notifications page only; push to the phone deferred | Your call: no scheduler or push service needed yet. |
| Time | All times are India time (`Asia/Kolkata`). Moments stored as UTC ISO strings, trip days as `YYYY-MM-DD` strings; formatted with date-fns + `@date-fns/tz` | Your call: IST only, one zone everywhere. |
| Hosting | Vercel Hobby (free) for both the app and the API; preview deploys turned off | One host; previews would hit the one real database and break Google sign in redirects. |
| Environments | One Atlas database and one R2 bucket shared by local dev and production | Your call; see Consequences. |
| Local dev | `pnpm dev` runs Vite plus the Hono app on Node (`@hono/node-server`, watch mode); Vite proxies `/api` to it | Same origin locally, so sign in cookies behave like production. |
| Testing | Vitest (logic) + Playwright (real browser), installed when first needed | Prototype tier: no suite required, tools ready when wanted. |
| Lint and format | Decided by `/audit` after the scaffold | Captured from the real project, not guessed here. |
| Observability | Vercel function logs and structured `console` logs only | Error monitoring is deferred in the scope. |
| Not decided here | PDF export, ZIP export, offline conflict rules, data shape | Each belongs to its own feature spec (#20, #17, #11, #3). |

**Repo layout** (single package):

```
src/            React app (routes/, components/, lib/)
server/         Hono app: routes, auth, db, r2, services
api/            Vercel entry: index.ts hands requests to the Hono app
shared/         Zod schemas and inferred types used by src/ and server/
scripts/        db-indexes.ts and other one off scripts
public/         icons, manifest assets
```

## Wiring and conventions

Settled here so the scaffold and every Release 1 feature build the same way.

**Vercel and Hono wiring**
- Vercel project uses the Vite preset, output `dist`. `vercel.json` rewrites `/api/(.*)` to `/api` and every other path to `/index.html` (so app routes work on refresh).
- `server/app.ts` builds `new Hono().basePath('/api')`, routes attached with chained `app.route(...)` so the RPC types infer, and exports `type AppType`. `api/index.ts` exports the handler (`hono/vercel` `handle`; if it misbehaves on the Node runtime, switch to `@hono/node-server/vercel`, confirm on the first deploy).
- Module format: ESM (`"type": "module"`), relative imports between `api/`, `server/` and `shared/` (no tsconfig path aliases on the server side, since Vercel compiles `api/` on its own).
- Two tsconfigs: one for `src/` (DOM libs) and one for `server/` + `api/` (Node), both including `shared/`. The app imports `AppType` with `import type` only, so no server code lands in the browser bundle.

**API contract**
- Requests validated with `@hono/zod-validator` using the schemas in `shared/`.
- One error body for every failure: `{ "error": { "code": string, "message": string, "fields"?: Record<string,string> } }` with a fitting status (400 validation, 401 signed out, 403 not a member, 404, 409, 500).
- The app calls the API through a small wrapper around `hc<AppType>` that throws a typed error on any non 2xx response, so TanStack Query sees failures.
- No state change on GET. All writes are POST, PATCH or DELETE with `Content-Type: application/json`.
- Creates are idempotent: the client sends the record's UUIDv7 `_id`; if it already exists (a replayed offline create) the API returns the existing record with 200 instead of an error.
- All TanStack Query mutations use a `mutationKey` and are registered with `queryClient.setMutationDefaults`, so paused offline mutations can resume after a reload.

**Auth wiring**
- Better Auth instance created once at module scope in `server/auth.ts`, mounted with `app.on(['GET','POST'], '/auth/*', c => auth.handler(c.req.raw))` under the `/api` base path.
- `session.cookieCache` turned on so most API calls skip a database read for the session.
- A session middleware puts `user` on the Hono context; a `requireUser` guard returns 401; a `requireTripMember(tripId)` helper returns 403 (this is the one shared membership check).
- The app uses `createAuthClient` from `better-auth/react`.
- `BETTER_AUTH_URL` is the browser facing origin (locally the Vite origin `http://localhost:5173`, not the Node port), so cookies and the Google callback match through the proxy.
- Rate limit storage set to the database, since memory counters reset on every serverless instance.

**IDs and time**
- User and session IDs are Better Auth's own string IDs; every app record references users by that string. UUIDv7 (the `uuid` package, `v7()`) is used for app records only. Collections are typed as `Collection<{ _id: string; ... }>`, and the API checks that client sent IDs are valid UUIDs.
- Moments are stored as `Date.prototype.toISOString()` strings (`YYYY-MM-DDTHH:mm:ss.sssZ`) so string sorting is time sorting. Trip days are `YYYY-MM-DD`. `createdAt` and `updatedAt` are always set by the server.

**MongoDB connection**
- One `MongoClient` per function instance at module scope, `maxPoolSize: 5`, `serverSelectionTimeoutMS: 5000`; registered with `attachDatabasePool` from `@vercel/functions` so idle connections close cleanly.
- `pnpm db:indexes` is idempotent, also creates indexes Better Auth's collections need (unless the adapter makes them), and asks for confirmation before running, since dev and prod share one database.
- Deleting a trip: one MongoDB transaction removes all its records, then the API deletes its R2 files (best effort, safe to retry; leftovers are harmless orphans).

**R2 attachments flow**
- Upload: the app asks the API for an upload link (after the membership check). The API checks type against an allowlist (PDF, JPEG, PNG, WebP, HEIC) and a size cap (10 MB), then returns a presigned PUT (5 minutes) for key `trips/{tripId}/{attachmentId}` with `Content-Type` and `Content-Length` signed in. The app uploads straight to R2, then calls a confirm route; the API checks the object exists and its size with a HEAD request, then saves the attachment record. Unconfirmed files are cleaned up on trip delete.
- Download: a presigned GET (5 minutes) with `Content-Disposition` set.
- The R2 bucket has a CORS rule allowing PUT and GET from the app origins (`http://localhost:5173` and the production domain) only.

**PWA and storage**
- Workbox `navigateFallbackDenylist: [/^\/api\//]`, and no `runtimeCaching` for `/api`. The service worker only caches the app shell; TanStack Query is the only data cache. (Without the denylist, Google sign in breaks once the app is installed.)
- The saved query cache uses a `buster` of user ID plus app version, and signing out clears the query cache and its saved copy.
- The app prompts people to install it to the home screen, because iPhone Safari can wipe IndexedDB (photos and cache) after 7 days unused when not installed; installed apps are exempt.

**Server config**
- One Zod validated env module (`server/env.ts`); the API fails at startup with a clear message if a variable is missing.

**Key invariants** (the build must keep these true):
- Every trip scoped read or write in the API checks that the signed in user is a member of that trip. MongoDB has no row level security, so this check is the only wall; it lives in one shared helper, never repeated by hand per route.
- Nothing about photos is ever sent to the API or R2.
- The API is same origin only (`/api/...`) and opens no CORS (permission for other sites to call it). The only cross site traffic is presigned uploads and downloads to R2, allowed by the bucket's own CORS rule.
- No GET request changes data.
- Secrets live only in server environment variables, never in `VITE_` variables (those are shipped to the browser).
- The MongoDB client is created once per function instance and reused (cached on a module variable), never per request.
- Deleting a trip removes everything under it (items, bookings, contacts, lists, expenses, attachments in R2) in the API, since MongoDB will not cascade for you.

**Security model** (stack level; feature specs add the per feature rules):
- Session cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, set by Better Auth on the app's own domain.
- Trip access: member or owner only, through the shared membership check. Public share pages (#19) read from a separate, already cleaned copy, never from the live trip.
- R2 bucket is private; files are reached only through presigned links the API issues after the membership check.
- Atlas network access must allow `0.0.0.0/0` because Vercel's outbound addresses change; the database user gets a strong password and access to this one database only.

**Configuration required**:
- `MONGODB_URI`: Atlas connection string.
- `MONGODB_DB`: database name (e.g. `travel_album`).
- `BETTER_AUTH_SECRET`: random secret for signing sessions (generate once).
- `BETTER_AUTH_URL`: public base URL of the app (local and production values differ).
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: Google OAuth client from Google Cloud Console, with redirect URLs for local and production.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`: Cloudflare R2 access.

## Consequences

**Positive**:
- Everything runs on free tiers: Vercel Hobby, Atlas M0, R2 free allowance, no auth vendor.
- One language, one repo, one deploy; Zod types flow from form to API to database.
- Photos stay private by design, since no server code path touches them.
- The offline cache approach (TanStack Query) means Release 1 code is already shaped for Release 2.

**Negative / tradeoffs**:
- MongoDB will not enforce relationships, cascades, or "only members can read" for you. The API must do all of it, and a missed check leaks a trip. This is the biggest ongoing risk of the MongoDB choice.
- Reports like "spent by category" and "who owes whom" need aggregation pipelines or in code math instead of simple SQL.
- Serverless cold starts: the first request after idle opens a new MongoDB connection, which can take around a second.
- Atlas M0 has limits (512 MB, a connection cap, no backups on the free tier). Fine for trip data, but nothing restores a bad delete.
- IST only: a trip abroad shows foreign local times in India time. Changing this later means adding a time zone field to items and migrating.
- One database for dev and prod: a bad script or test run locally edits real trips. Be careful with `db:indexes` and any seed scripts.
- No password reset email: a person who forgets their password must use Google sign in, or you reset it by hand in the database.
- Photos live in one browser on one device. Clearing site data or losing the phone loses them unless exported (#17).
- No push notifications: reminders only appear when the app is open.

**Neutral**:
- Push notifications later will need a scheduler (e.g. a message queue with delayed delivery) and switching the service worker to the `injectManifest` strategy.
- The Hono RPC client couples the app to the API's route types; renaming a route surfaces as type errors, which is the point.

## Follow-up

- [ ] First scaffold milestone: test Google sign in inside the installed PWA on an iPhone. If it returns signed out (the cookie can land in Safari instead of the app), use email and password inside the installed app and note it.
- [ ] Agent skills: declined for now: Better Auth, shadcn/ui, TanStack, Hono and others found; MCP servers (MongoDB, shadcn, Playwright, Vercel) declined. Record under `Declined:` in root `AGENTS.md` (via `/audit`).

- [ ] Update the scope: #12 "Reminders & notifications" becomes an in app notifications page; push notifications move to Deferred. Run `/scope` to reconcile.
- [ ] The data model spec (#3) should settle embed vs separate collections (e.g. expense splits embedded in the expense, itinerary items as their own collection for concurrent edits) and the index list.
- [ ] The offline spec (#11) should settle the conflict rule (likely last write wins per record using `updatedAt`) and how attachments are cached for offline.
- [ ] Better Auth's built in rate limiting stores counters in memory by default, which is weak on serverless; the sign in spec (#5) should choose database storage for it.
- [ ] Consider separate dev and prod databases later (free in the same Atlas cluster) if you start running scripts locally.
- [ ] Record the stack and repo layout in root `AGENTS.md` (via `/audit` after the scaffold).
