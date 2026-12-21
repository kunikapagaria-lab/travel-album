# Server (Hono API)

## Overview

One Hono app (`server/app.ts`) served on Vercel through `api/index.ts` (all `/api/*` paths) and locally through `server/dev.ts`. It owns accounts, trips, itineraries, bookings, money, packing, todos, contacts, reminders, sync and file links. Data is in MongoDB Atlas, files in Cloudflare R2 through presigned URLs.

## Key files

| File                                                   | Owns                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `server/app.ts`                                        | App setup, middleware order (database revive, then session guard), error handler                        |
| `server/db.ts`                                         | Mongo client, `reviveDb`, `pingDb` (health check)                                                       |
| `server/auth.ts`, `session.ts`, `guard.ts`             | better-auth, session lookup, route guard                                                                |
| `server/membership.ts`                                 | Who may see or change a trip, by role                                                                   |
| `server/collections.ts`, `indexes.ts`                  | Typed collections and the index script                                                                  |
| `server/errors.ts`, `validate.ts`                      | Error shapes and Zod request validation                                                                 |
| `server/domain/`                                       | Pure view building, for example `toTripCard` and `toTripView`                                           |
| `server/<feature>/`                                    | One folder per feature, routes in `server/routes/`                                                      |
| `server/share/`                                        | Publish, update and turn off the shared itinerary, and the head tags for link previews (`page-head.ts`) |
| `server/itinerary/read.ts`                             | Reads an itinerary with Gemini (spec 0026): the key, daily caps in `aiUsage`, and the checked answer    |
| `server/public/itinerary.ts`                           | `toPublicItinerary`, the allow list that builds what a stranger may see                                 |
| `server/routes/share.ts`, `public.ts`, `share-page.ts` | Owner share routes, the no sign in data route, and the `/s/:slug` page                                  |

## Conventions

- Validate every request with the shared Zod schemas. The app uses the typed Hono client (`hc<AppType>`), so changing a route shape changes the app's types.
- Check the member's role on the server every time. The client hiding a button is not protection.
- Keep `server/errors.ts` free of database imports. Importing the database there breaks tests that run without environment variables.
- Anything public (the shared itinerary) must be built from an allow list of fields.

## Gotchas

- After one failed connect the driver keeps a closed topology and every call fails with `MongoTopologyClosedError`. `reviveDb(force)` reconnects, and `pingDb` heals once.
- The Atlas network allow list must include the Vercel addresses, or the health check reports `db: down` with a reason.
- Scripts in `scripts/` run with plain `tsx` and load `.env` themselves with `process.loadEnvFile`.

## Agent skills

- [mongodb](../.claude/skills/mongodb/): `mongodb/agent-skills`, MongoDB and Atlas usage
- [mongodb-connection](../.claude/skills/mongodb-connection/): `mongodb/agent-skills`, client and pool settings
- [mongodb-query-optimizer](../.claude/skills/mongodb-query-optimizer/): `mongodb/agent-skills`, query and index tuning

## Related specs

- [0001 stack and architecture](../docs/specs/0001-stack-architecture/index.md)
- [0002 data model and privacy](../docs/specs/0002-data-model-privacy)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
