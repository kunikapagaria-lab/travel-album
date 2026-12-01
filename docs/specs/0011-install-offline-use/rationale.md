# 0011. Install and offline use: rationale

## Context

Trip Album is meant to be used during the trip, which is exactly when the signal is worst: on planes, abroad without roaming, in mountains and underground stations. Release 1 works only online. If the phone cannot reach the API, trips, tickets and contacts do not open, and any edit fails.

Release 1 was built with this in mind (spec 0001). TanStack Query is the only data cache. Every write has a `mutationKey`, so paused writes can come back after a reload. Records get their ids on the phone (UUIDv7), so creates are safe to send twice. Write endpoints take partial field patches. The session check already falls back to the last known person when offline. The service worker caches the app shell, while `/api` is never cached. What is missing is saving the cache to the phone, filling it for trips you have not opened, replaying queued writes, keeping it fresh, and keeping ticket files on the phone.

The forces: one developer, no money, free tiers only, so no new infrastructure. A small group (up to 20 members per trip) edits the same plan, sometimes at the same time, sometimes offline for hours. Ticket files are private R2 objects behind short lived signed links. iPhone Safari may clear the storage of a site that is not installed after 7 days unused, so installing matters as much as caching. Within a trip, data is bounded (500 items, 200 bookings, 200 contacts, 100 files of up to 10 MB).

Without a decision, the app fails at the one moment it is most needed, and offline edits are lost or applied in surprising ways.

## Options considered

### Option 1: Saved TanStack cache plus a revision based sync call (chosen)

Save the existing TanStack Query cache and its paused writes to Dexie with the official persist client. Add one `POST /api/sync` that takes the phone's per trip revision numbers and returns full data for the trips that changed, plus the trips you left. Ticket files are stored as Blobs in Dexie.

**Pros**:
- Builds on exactly what Release 1 set up; screens keep reading the same query keys.
- No new collections and no deletion log: replacing a whole trip's data handles deletes for free.
- One request per sync instead of four per trip.

**Cons**:
- Every write path must bump `rev`; forgetting one makes phones stale.
- A changed trip is sent whole, not as a diff; fine at these limits, wasteful if trips ever grow very large.

### Option 2: Saved TanStack cache plus prefetching through the existing endpoints

Same saved cache and queue, but on open and reconnect, call the existing trips, items, bookings and contacts endpoints for every trip.

**Pros**:
- No server change at all.
- Simplest to reason about.

**Cons**:
- Four requests per trip on every open; with 20 trips that is 80 requests on a weak connection.
- No cheap way to know nothing changed, so it downloads everything every time.

### Option 3: Delta sync with a deletion log

Return only records changed since a timestamp, and keep a `deletions` collection so phones learn about removals.

**Pros**:
- The smallest transfers.
- Scales to very large trips.

**Cons**:
- A new collection, a cleanup rule for old deletion records, and careful handling of clock order between writes.
- The phone has to merge record level changes into the cache, which is much more code than replacing a trip.

### Option 4: A sync engine or local first database

Replace TanStack Query with a sync engine (a library that keeps a local database in sync with the server automatically).

**Pros**:
- Real time updates and conflict handling come built in.

**Cons**:
- Rewrites the whole Release 1 data layer.
- Usually needs a hosted service or a different backend, against the free tier, minimal parts constraint.

## Rationale

Option 1 fits the forces best. Release 1 deliberately shaped the data layer for a saved TanStack cache, so the phone side is configuration and wiring rather than a new architecture. The revision number solves the two hard parts of sync (knowing what changed, and learning about deletes) with one integer per trip, which is far less to build and operate than a deletion log (Option 3). Option 2 was close on simplicity, but with "all my trips" saved on the phone it turns every app open into dozens of requests on exactly the weak connections this feature is for. Option 4 is the most capable but would rewrite working code and add infrastructure for a personal app with no deadline.

Last write wins per field was chosen because the API already applies partial patches field by field, so it is the behaviour you get for free and it keeps two people's edits to different fields. The cost is that same field collisions resolve silently, which is acceptable for a trip plan where the later edit is usually the intended one. Deletes win over offline edits, since recreating deleted items surprises people more than a dropped edit with a clear toast. Rejected changes go to a visible list rather than vanishing, so nothing is lost without the person seeing it.

Ticket files go in Dexie rather than the service worker cache, because the download links are short lived signed URLs that change every time, which makes cache matching awkward, and because Dexie lets the app list, mark and delete files per trip, and clear them on sign out in the same place as everything else. Membership actions, trip delete and file uploads stay online only: they are rare, hard to undo, and replaying them hours later is more dangerous than asking for a connection.

**Smaller calls made while writing:**
- Queue order per trip using TanStack mutation `scope` (runs one at a time per trip). Runner up: one global queue, which is simpler but lets one stuck trip block the others.
- Saved cache has no expiry (`maxAge: Infinity`), relying on sync, sign out clearing and the version buster. Runner up: a 90 day limit, which would wipe offline data for someone who has not opened the app in a while, right before a trip.
- Server errors retry 3 times before going to the failed list. Runner up: retry forever, which could hide a real bug behind a spinner.
- A sync skips trips with waiting changes. Runner up: apply then replay optimistic updates on top, which is more correct while waiting but much more complex.
- Files download one at a time, nearest trip first, on any connection, as you picked. Runner up: parallel downloads, which finish faster but compete with the sync on a weak signal.

**Changes after the cross check (2026-12-01):** a read only review found that many trip writes bypass `tripScope` (so the `rev` bump moved into each trip document update plus a `bumpRev` helper), that the sync must read `rev` before records, and that offline created trips, app updates and expired sessions could wipe waiting changes (so the queue is now saved separately, and pending trips are left out of `have` and never treated as gone). It also settled how revisions are stored on the phone, the mutation key shape, optimistic record building, per kind 404 handling, retry rules, the in app file viewer, a 30 day file download horizon, and install detection on iPad and other iOS browsers. Skipping pending trips was kept over "apply then replay", with one shared `hasWaitingChanges` helper so the skip logic lives in one place.
