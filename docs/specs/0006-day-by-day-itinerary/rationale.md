# 0006. Day by day itinerary: rationale

The decision record behind [index.md](index.md). `/develop` builds from `index.md` and can skip this file.

## Context

The itinerary is what the group opens the app for while planning: a list of days, each with the things they will do. Spec 0002 already fixed what an item is (title, category, day or Not scheduled, an optional span over several days, a time, a place, notes, a public tip, a rough cost, an order key) and how a day's entries are ordered. Spec 0005 built the trip page with a Plan tab that still says "Coming soon". What is open is how the group sees, edits and orders those items on a phone, and how one person's changes reach the others.

The forces: it is a mobile first web app used by a small group of friends (up to 20 members, up to 500 items per trip), built and run by one person on free tiers. Group data lives in MongoDB behind a Hono API on Vercel functions, so there is no always on server for live push. Every item edit can come from any member, so two people can touch the same day at the same moment, and the order of untimed items must survive that without renumbering or breaking. Everything is in India time (spec 0001). Offline editing is a later release (#11); for now the app must simply refuse to save while offline and say so.

Things later features lean on: bookings (#8) will appear in the same day sections, Today view (#10) reads the same items for "what's next", and the shared itinerary (#19) publishes the public fields (title, place name, day title, public tip, rough cost). Getting the order key, the time handling, and the day structure right now saves reshaping them three times later.

## Options considered

### Option 1: One list call, shared item sheet, server computed order keys (chosen)

Load every item of the trip with one `GET`, lay out the days on the client, and write through small routes (`POST`, `PATCH`, `DELETE`, `move`) under the trip. The server builds `startAt` from the day plus an `HH:mm` time, and builds `sortKey` from the item's new neighbours, falling back to the end of the day when the neighbours have changed. Reorder by drag with dnd-kit, optimistic with rollback. Companions' changes arrive when the app regains focus.

**Pros**:
- The server always computes from current data, so concurrent reorders and day changes cannot produce a broken order or a `startAt` on the wrong day.
- One request draws the whole plan; the 500 item cap keeps it small.
- Fits the existing pattern from spec 0005 (Hono routes, TanStack Query keys, `requireTripMember` then `tripScope`).

**Cons**:
- Not live: two people editing side by side see each other only on refocus or after a save.
- A move needs a server round trip to get the final key, so the client shows an optimistic order first and may correct it.

### Option 2: Client computed keys and times, plain CRUD only

The client computes `sortKey` with `sortKeyBetween` from its cached neighbours and sends a full `startAt`; the server only validates. Reorder is just a `PATCH` of `sortKey`.

**Pros**:
- Fewer routes (no `move`), and the server stays a thin validator.
- Instant final order on the client.

**Cons**:
- With a stale cache, a companion's earlier move can leave the cached neighbours out of order; `fractional-indexing` then throws or two items get the same key, and the order turns arbitrary.
- Every day change needs the client to rebuild `startAt` correctly in India time; a bug there writes a time on the wrong day.

### Option 3: Live sync with polling or a realtime channel

Same data shape, but the plan stays current on its own: poll every 30 seconds, or add a realtime service (MongoDB change streams need a long lived server, so it would mean a hosted realtime provider).

**Pros**:
- Feels collaborative: changes appear while you look at the plan.
- Fewer "someone deleted this item" moments.

**Cons**:
- Polling costs requests on the free tier for little gain in a small group; a realtime provider is a new paid or rate limited service to operate.
- Vercel functions cannot hold change stream connections, so the realtime route is a real architecture change, not a feature detail.
- You chose refetch on focus for this release.

## Rationale

The real risk in this feature is not the screen but the shared order. Any member can reorder or move items, a phone's cache can be minutes old, and fractional keys only work if each new key is built between two keys that are actually neighbours. Computing the key on the server from the neighbours' current stored keys (with a safe fallback to the end of the day) removes that whole class of bug, which is why Option 1 beats Option 2 even though it adds one route. The same logic applies to `startAt`: composing it on the server from a day and an `HH:mm` time keeps spec 0002's "start time matches the start day" rule in one place and makes "change the day, keep the time" automatic.

Live sync (Option 3) solves a problem a small friends group rarely has while planning, and the hosting (stateless Vercel functions) makes true realtime a new piece of infrastructure. Refetch on focus, plus reloading after every save, gives the "companion sees it after refreshing" promise in the scope at no running cost. If the group finds it stale in practice, polling can be added to the same query in one line.

The UI choices follow from a phone in a hand: one scroll with sticky day headers and day chips shows the whole trip and still lets you jump; one item sheet for add and edit keeps a single code path; drag only within a day avoids fiddly long distance drags in a long list, with the day field in the form for moves. dnd-kit's core and sortable packages were chosen over its newer React API (still before 1.0) and over native drag based libraries (weak touch support) because they are stable and ship touch, keyboard and screen reader support out of the box, which the plan needs to be usable by everyone.

Free text places with an optional maps link were chosen over a place search provider: no key, no quota, no network dependency for typing, and Google Maps' universal search link opens the right app on both Android and iPhone. Limiting links to `https` matters because a companion's link opens on your phone.

Rough cost needs a currency, and nothing could set one, so the currency picker joins trip details now, with the lock spec 0002 already requires.
