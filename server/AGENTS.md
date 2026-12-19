# Server (Hono API)

## Overview

One Hono app (`server/app.ts`) served on Vercel through `api/index.ts` (all `/api/*` paths) and locally through `server/dev.ts`. It owns accounts, trips, itineraries, bookings, money, packing, todos, contacts, reminders, sync and file links. Data is in MongoDB Atlas, files in Cloudflare R2 through presigned URLs.

## Key files

| File | Owns |
|---|---|
| `server/app.ts` | App setup, middleware order (database revive, then session guard), error handler |
| `server/db.ts` | Mongo client, `reviveDb`, `pingDb` (health check) |
| `server/auth.ts`, `session.ts`, `guard.ts` | better-auth, session lookup, route guard |
| `server/membership.ts` | Who may see or change a trip, by role |
| `server/collections.ts`, `indexes.ts` | Typed collections and the index script |
| `server/errors.ts`, `validate.ts` | Error shapes and Zod request validation |
| `server/domain/` | Pure view building, for example `toTripCard` and `toTripView` |
| `server/<feature>/` | One folder per feature, routes in `server/routes/` |

## Conventions

- Validate every request with the shared Zod schemas. The app uses the typed Hono client (`hc<AppType>`), so changing a route shape changes the app's types.
- Check the member's role on the server every time. The client hiding a button is not protection.
- Keep `server/errors.ts` free of database imports. Importing the database there breaks tests that run without environment variables.
- Anything public (the shared itinerary) must be built from an allow list of fields.

## Gotchas

- After one failed connect the driver keeps a closed topology and every call fails with `MongoTopologyClosedError`. `reviveDb(force)` reconnects, and `pingDb` heals once.
- The Atlas network allow list must include the Vercel addresses, or the health check reports `db: down` with a reason.
- Scripts in `scripts/` that need `.env` run with `node --env-file=.env --import tsx`, because tsx alone cannot load dotenv.

## Related specs

- [0001 stack and architecture](../docs/specs/0001-stack-architecture/index.md)
- [0002 data model and privacy](../docs/specs/0002-data-model-privacy)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
