# Verify: Data model and privacy levels · spec 0002 · updated 2026-11-30
_Steps derived from spec 0002 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [x] `pnpm typecheck` → passes, including the two `@ts-expect-error` privacy map checks in `tests/schemas.test.ts` (a missing or extra privacy level fails the compile) → AC-4
- [x] `pnpm test` → 39 tests pass: schemas accept good and reject broken documents, money, phone, India time, stage, done rules, timeline order, date change trim and shift, registry completeness, no raw database use outside the allowed modules, public snapshot leaf walk and leak check → AC-1, AC-2, AC-4, AC-5, AC-6, AC-7, AC-9, AC-10
- [x] Plant a leak (in `server/public/itinerary.ts`, set `placeName` from `raw.place?.address`) → `pnpm test` fails on the AC-5 tests; undo it → AC-5
- [x] With `MONGODB_URI` in `.env`: `pnpm check:db` → "All 9 database checks passed" and "Dropped travel_album_check_…" (a throwaway database; real data is not touched) → AC-2, AC-3, AC-6, AC-7, AC-8, AC-10, AC-11, AC-12
- [x] `pnpm db:indexes` → answer `y`; it lists the Release 1 indexes; run it again and nothing changes → AC-8
- [ ] In Atlas (Collections, then Indexes on `trips`): `members_userId_startDay` and the unique `inviteToken_unique` exist → AC-8

## Review
- [ ] Spec 0002 later release table and the comment in `shared/schema/index.ts` name every later collection with its scoping key; none needs a Release 1 field change → AC-9

## Acceptance-criteria coverage
- AC-1 schemas: `pnpm test` (schemas.test.ts)
- AC-2 membership: `pnpm test` (rules) and `pnpm check:db`
- AC-3 my trips: `pnpm check:db`
- AC-4 privacy levels everywhere: `pnpm typecheck`
- AC-5 public snapshot: `pnpm test` (public-itinerary.test.ts) and the planted leak
- AC-6 date changes: `pnpm test` (plan) and `pnpm check:db` (transaction)
- AC-7 cascade: `pnpm test` (registry) and `pnpm check:db`
- AC-8 indexes: `pnpm check:db`, `pnpm db:indexes`, Atlas
- AC-9 later collections: review
- AC-10 scoped access: `pnpm test` and `pnpm check:db`
- AC-11 leave and remove: `pnpm check:db`
- AC-12 races: `pnpm check:db`
