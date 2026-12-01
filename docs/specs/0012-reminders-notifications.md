# 0012. Reminders worked out on the phone, with read state synced to your account

**Date**: 2026-12-02
**Status**: Accepted

## Summary

Trip Album gets three kinds of reminder: one a set time before an item or booking, a morning summary on each trip day, and a "leave by" alert when an item has a travel time. The phone works them out from the trip it already keeps offline, so they show even with no signal; nothing is pushed to the phone, so you see them when the app is open (a bell next to your avatar, plus a short toast). What you have read, and your reminder settings, are saved to your account so every device agrees. Push to a closed phone stays deferred, as spec 0001 decided.

## Context

Release 3 asks for reminders during a trip. The scope row first imagined phone push (a reminder arriving with the app closed), but spec 0001 chose an in app list only and deferred push, because the host (Vercel's free plan) can run a scheduled job only once a day; a reminder at an exact minute would need an extra timer service and a custom service worker. The engineer confirmed the in app list for this release.

The forces: signal on the road is patchy (spec 0011 made the trip fully usable offline), every trip time is India time (`Asia/Kolkata`, `shared/time.ts`), and the app already computes "what's next" on the phone from cached data for the Today view (spec 0010), with the done rule shared in `shared/`. A group is at most 20 people and a trip holds a few hundred entries at most, so volume is tiny.

Two pieces of state are personal and must follow the person across devices: their reminder settings (lead times, morning time, which types are on, muted trips) and which reminders they have already read. Spec 0002 reserved a private `notifications` collection for Release 3 with a `dedupeKey` and `readAt`.

Prerequisites all exist: sign in (0004), membership checks (0002, 0005), itinerary items (0006), bookings with `travellerIds` (0007), trip stages and the done rule (0010), and the offline cache, change queue and 2 minute sync loop (0011).

## Requirements

**User stories**:
- As a traveller, I want a reminder before each timed plan item and each of my bookings, so I don't miss a flight or a booked table.
- As a traveller, I want a short summary each trip morning, so I know what today holds.
- As a traveller, I want a "leave by" alert when someone has noted how long it takes to get somewhere, so I set off on time.
- As a traveller with patchy signal, I want reminders to keep working offline, and what I've read to stay read on my other devices.
- As a person in several trips, I want to set my own lead times and morning time, turn types off, and mute a trip.

**Acceptance criteria**:
- **AC-1**: A "before" reminder becomes due at start minus your lead time for every timed itinerary item and every booking with a start time: `flightLeadMinutes` for flight bookings, `leadMinutes` for everything else. Items with no start time produce none. Done and past are checked at the current time: an item that is done (the shared done rule, including the group's done ticks) or a booking that is past (one with no end time counts as past at its start) shows no reminder, even if its due time has already passed.
- **AC-2**: Itinerary item reminders (before and leave by) go to every member of the trip. Booking reminders go only to the people in that booking's `travellerIds`.
- **AC-3**: A morning summary becomes due at your `morningTime` (India time) on each day from the trip's start day to its end day. It counts the items that start that day (timed or not) plus the bookings that start that day and that you travel on, and names the first one: the earliest start that day, in timeline order, using the item's or booking's `title` ("4 things today, first: Train to Gaya at 06:40"); a day with none says "Nothing planned today". It stays in the list until the end of that day.
- **AC-4**: A "leave by" alert exists only for an item or booking with both a start time and a `travelMinutes`. Leave time = start minus travel time; the alert becomes due 10 minutes before the leave time and reads "Leave by 09:40 for Train to Gaya (45 min)". The same done and past exclusions as AC-1 apply.
- **AC-5**: A due reminder shows from its due time until the earliest of: 24 hours after it, the moment its item is done or its booking is past, or (morning summary) the end of its day. Then it drops off. Each reminder's key includes its due time, so moving an item or changing a lead time produces a fresh, unread reminder.
- **AC-6**: A bell sits next to your avatar wherever the avatar shows (opening screen when signed in, trips home, See all) and in the trip page header. Its badge counts unread due reminders across all your trips. Tapping it opens a sheet listing due reminders grouped by trip, newest first, unread ones marked. Tapping a reminder marks it read and opens its item (the Plan page on that day, `/trips/$tripId/plan?day=YYYY-MM-DD`) or booking (its details sheet, `/trips/$tripId/tickets?booking=<id>`), or the Today screen for a morning summary. Those two page parameters are new. "Mark all read" marks every listed one read.
- **AC-7**: The app remembers, in memory for the current page load, which reminder keys it has already toasted. Whenever it opens, returns to the screen, or a 30 second tick finds unread due reminders not yet toasted: one such reminder shows its own text; two or more show one toast, "3 reminders", with a View button that opens the bell sheet. A key is never toasted twice in one page load. After you save new lead times or a morning time, the replacement reminders for ones already showing count as already toasted (they stay unread). Due state is worked out again every 30 seconds while open and on focus. No permission prompt is ever shown.
- **AC-8**: Read state is saved to your account: a reminder read on one device shows as read on another after that device's next sync tick (at most about 2 minutes) or when it regains focus.
- **AC-9**: With no signal, reminders still appear from the saved trip data and your saved settings. Marking read offline shows as read at once, waits in the existing change queue, and is sent when the connection returns; it is never lost. "Mark all read" across several trips sends one request per trip.
- **AC-10**: "Reminders" in the account menu opens a sheet with: three switches (Before items, Morning summary, Leave by), lead time (5 to 720 minutes, default 30), flight lead time (15 to 1440 minutes, default 180), morning time (05:00 to 11:00, default 07:00), and your muted trips with an unmute button. A person who never saved settings gets these defaults. Saving needs a connection; offline it shows the existing online only message.
- **AC-11**: Each trip's menu has "Mute reminders" / "Unmute reminders". A muted trip produces no reminders of any type for you; other members are unaffected. Muting and unmuting need a connection; offline they show the same online only message as AC-10.
- **AC-12**: Itinerary items and bookings get an optional "Travel time" (whole minutes, 1 to 720) in their add and edit sheets, visible and editable by the group, never in the shared public itinerary. It syncs, queues offline, and handles edit clashes like the other fields.
- **AC-13**: Trips that are completed (by date or ended by hand) produce no reminders. Other trips produce reminders by due time whatever their stage, so a 01:00 flight on day 1 still reminds you the evening before.
- **AC-14**: You can only read and change your own settings and read records. Marking a reminder read for a trip you are not a member of is refused with 404; muting a trip you are not in is refused with 404; saving settings whose muted list holds a trip you have since left simply drops that id. Leaving or being removed from a trip deletes your read records for it and takes it off your muted list; deleting a trip deletes everyone's read records for it and takes it off everyone's muted list.

## Options considered

### Option 1: Work reminders out on the phone, sync only read state and settings

A pure function in `shared/` builds the due list from the cached trips, items, bookings, your settings and your read keys. The server stores only settings and small read records.

**Pros**: works offline; no scheduler, no new background job; reuses the Today pattern and the shared done rule; tiny write volume (one row per reminder you read).
**Cons**: a trip whose data is not yet on the phone produces no reminders until it syncs; the same rules would have to run on the server if push arrives later (mitigated by keeping them in `shared/`).

### Option 2: Server writes notification rows

The API (on open, or once a day via Vercel's daily job) writes one `notifications` row per reminder per person, and the phone reads them.

**Pros**: one list identical on every device; rows already exist if push is added later.
**Cons**: nothing new appears offline; a daily job can't hit minute level times, so rows must be written ahead and fixed up whenever an item moves; many more writes and more ways to go stale (a stored derived value).

### Option 3: Phone only, read state kept on the device

Same as Option 1 but read state lives in the phone's local database.

**Pros**: no new collection or endpoints.
**Cons**: reading on the laptop doesn't clear the phone's badge; the engineer asked for read state synced to the account.

## Decision

**Chosen option**: Option 1: Work reminders out on the phone, sync only read state and settings.

Reminders are derived on the phone by `shared/reminders.ts` from data already cached offline; the API stores each person's `reminderSettings` and `notifications` read records, and items and bookings gain an optional group level `travelMinutes`.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`)

## Rationale

The deciding forces are patchy signal and the host's once a day scheduler. Option 1 is the only one that shows a reminder on time with no signal and needs no timer service; it is the same choice spec 0010 made for Today, and keeping the rules in `shared/` keeps the door open for push later. Option 2 stores derived values that go stale whenever an item moves and still can't hit exact minutes on Vercel's free plan. Option 3 fails the engineer's synced read state requirement; the cost of syncing it (one upsert per read, one small list query per sync tick) is negligible at this size.

Decisions made while writing (each with the runner up):
- **Read records ride their own query, refreshed by the existing sync loop** rather than inside `POST /api/sync` (engineer's pick): keeps the per trip `rev` protocol about trips only. Runner up: fold into sync.
- **Queue scope for offline reads is one shared scope, `{ id: 'notifications' }`**, not the trip scope: a read must never hold back a trip's sync merge (spec 0011 skips trips with waiting changes). The offline queue today assumes one trip per change, so it gains an optional `scope` function on `OfflineDef` (used by `sendChange` and `retryFailed`), and an `onRefused: 'silent'` option so a 403, 404 or 422 drops the read with no toast, no "Didn't sync" row and no lost changes count. Reads are sent one request per trip. These queued reads are left out of the "N changes waiting" count. Runner up: `tripScope(tripId)` (rejected: it would block the trip's sync).
- **Mute and unmute are their own call** (`PUT /api/reminder-settings/muted/:tripId`), not a full settings save: a full save from a stale cache could overwrite changes made on another device. Runner up: refresh settings first, then full PUT.
- **A settings save silently drops muted trip ids you have left** rather than failing with 422, so a stale cache never blocks saving.
- **Unique index on `{ ownerId, dedupeKey }`**, replacing the `{ dedupeKey }` reserved in spec 0002: two members share the same key for the same item. The collection doesn't exist yet, so nothing breaks.
- **Read list window of 48 hours**: a reminder lives at most 24 hours after its due time (morning: to the end of its day), so 48 hours covers every visible one with margin. Runner up: 7 days (more rows for no visible gain).
- **Settings saved with one full replace (`PUT`)**, online only: tiny document, no merge needed; matches the engineer's "block offline" for settings.
- **Tick every 30 seconds while open**: lead times are whole minutes, so a reminder shows at most 30 seconds late; Today already ticks each second for its countdown, so the cost is nothing. Runner up: 60 seconds.

## Feature design

**Data model sketch**:

| Entity | Key | Fields | Relationships | Rules |
|---|---|---|---|---|
| `reminderSettings` (new) | `_id` = userId (string) | `beforeItem: boolean` (default true) · `morningSummary: boolean` (true) · `leaveBy: boolean` (true) · `leadMinutes: int 5..720` (30) · `flightLeadMinutes: int 15..1440` (180) · `morningTime: "HH:MM" 05:00..11:00` ("07:00") · `mutedTripIds: string[]` (≤100, unique values) · `updatedAt: Date` | 1:1 user | Private. Missing document = all defaults. Index: `{ mutedTripIds: 1 }` (for the cleanup `$pull`). |
| `items` (existing) | | + `travelMinutes: int 1..720 \| null` | | Level `group`. Missing on old documents reads as `null`. |
| `bookings` (existing) | | + `travelMinutes: int 1..720 \| null` (in the common shape, all types) | | Level `group`. Same. |
| `notifications` (reserved in 0002, built now as read records) | `_id` ObjectId | `ownerId` · `tripId` (required here) · `type: 'beforeItem' \| 'leaveBy' \| 'morning'` · `dedupeKey` · `data: {}` · `createdAt: Date` · `readAt: Date` | N:1 user, N:1 trip | Private to `ownerId`. A row exists only once read. Unique `{ ownerId: 1, dedupeKey: 1 }`; `{ ownerId: 1, readAt: -1 }` for the window read; `{ tripId: 1 }` for cleanup; TTL on `createdAt` 90 days. |

`dedupeKey` format: `beforeItem:item:<id>:<dueAt>`, `beforeItem:booking:<id>:<dueAt>`, `leaveBy:item:<id>:<dueAt>` (same for bookings), `morning:<tripId>:<day>:<dueAt>`; `dueAt` is the ISO instant. Read records are not themselves state machines; a reminder is `not yet due → due (unread) → read`, or `→ dropped` after its window.

**Derived reminder** (never stored; `shared/reminders.ts`):
```ts
type Reminder = {
  key: string            // dedupeKey
  type: 'beforeItem' | 'leaveBy' | 'morning'
  tripId: string; tripName: string
  ref: { kind: 'item' | 'booking'; id: string; day: string } | { kind: 'day'; day: string }
  dueAt: string          // ISO
  expiresAt: string      // min(dueAt + 24 h, end of IST day for morning); also hidden once the item is done or the booking past (checked at now)
  title: string; body: string
  read: boolean
}
deriveReminders(input: { trips, itemsByTrip, bookingsByTrip, settings, readKeys: Set<string>, userId, now }): Reminder[]
// returns reminders with dueAt <= now < expiresAt, newest first
```

**API surface** (all under `requireUser`; added to `server/app.ts` with chained `.route`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/reminder-settings` | GET | none | full settings (defaults filled in) | signed in | 401 |
| `/api/reminder-settings` | PUT | full settings body (zod, ranges above); ids in `mutedTripIds` for trips you are not (or no longer) in are silently dropped | saved settings | signed in | 401, 422 invalid |
| `/api/reminder-settings/muted/:tripId` | PUT | `{ muted: boolean }` (`$addToSet` or `$pull` on `mutedTripIds`) | saved settings | signed in; muting needs the membership helper, unmuting always works | 401, 404 (muting a trip you are not in), 422 |
| `/api/notifications/reads` | GET | `since` ISO (optional, default now − 48 h, clamped to ≥ now − 48 h) | `{ reads: { dedupeKey, readAt }[] }` (≤ 1000, newest first) | signed in, own rows only | 401, 422 bad `since` |
| `/api/notifications/reads` | POST | `{ tripId, reads: { type, dedupeKey }[] }` (1..100 per request, `dedupeKey` ≤ 200 chars and must start with `type:`); one trip per request | `{ ok: true }` | signed in; `tripId` passes the membership helper | 401, 404 (no such trip or not a member: the route turns the helper's 403 into 404 so a non member learns nothing), 422 |
| existing item and booking create/patch | POST/PATCH | + `travelMinutes?: int 1..720 \| null` | + `travelMinutes` | unchanged | unchanged |

`POST /api/notifications/reads` is idempotent: `bulkWrite` of `updateOne({ ownerId, dedupeKey }, { $setOnInsert: { tripId, type, data: {}, createdAt: now, readAt: now } }, { upsert: true })`; resending changes nothing.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| derive | now | device clock (`new Date()`), the same source Today uses |
| derive | item start instant | `startAt` (ISO) on the cached item; an item with `startAt` null has no reminder |
| derive | booking start instant | `startAt` (ISO) on the cached booking |
| derive | `dueAt` and the key's time part | `new Date(Date.parse(startAt) − minutes × 60000).toISOString()`, so the key is identical on every device |
| derive | lead time | `settings.flightLeadMinutes` when booking `type === 'flight'`, else `settings.leadMinutes` |
| derive | leave time, alert due | start − `travelMinutes` (item/booking column); due = leave − 10 min (constant `LEAVE_HEADS_UP_MIN = 10`) |
| derive | morning due | `istMoment(day, settings.morningTime)` for each day in `dayRange(trip.startDay, trip.endDay)` |
| derive | morning text (count, first entry) | cached items whose start day is that day, plus cached bookings that start that day with you in `travellerIds`; first = earliest `startAt`, ordered by `compareTimeline`; names from `title` |
| derive | done / past | `isItemDone` called with the item's next start (the `nextStartAfter` helper, moved to `shared/time.ts` in build step 1) and the group tick `item.doneOverride` (bookings have no tick); `isBookingPast` from `shared/time.ts`; checked at `now` |
| derive | which trips are scanned | the ids in the cached `['trips']` list; per id the cached `['trip', id]` (full `TripView`: members, `stageOverride`), `['items', id]` and `['bookings', id]`; a trip whose data is not cached yet is skipped |
| derive | trip completed | `tripStage(...)` including `stageOverride` from the cached `['trip', id]` |
| derive | recipient filter | `members` from the cached `['trip', id]` (`TripCard.members` holds only the first four, so it is not used); `booking.travellerIds` (bookings); `userId` from the session (`sessionQuery`) |
| derive | muted, type switches | cached settings query `['reminder-settings']`, refreshed on every sync tick |
| derive | read flag | union of the cached `['notification-reads']` keys, the server list from the last sync tick, and keys waiting in the queue |
| bell badge | unread count | `deriveReminders(...).filter(r => !r.read).length` |
| bell sheet | trip name, grouping | cached `['trips']` list |
| tap a reminder | where it opens | `ref` (item → Plan on `ref.day`; booking → Tickets details sheet; day → Today) |
| settings sheet | defaults | constants `REMINDER_DEFAULTS` in `shared/schema/reminder-settings.ts`, applied by the API when no document exists |
| POST reads | `ownerId` | session user, never the body |
| POST reads | `createdAt`, `readAt` | server clock at insert |
| GET reads | window | `since` param, else server now − 48 h |

**Key invariants**:
- A reminder's `key` is fully determined by type, ref, and `dueAt`; the same inputs always give the same key on every device.
- `deriveReminders` never shows a reminder outside `dueAt <= now < expiresAt`, for a muted or completed trip, for a type switched off, or for a booking you are not a traveller on.
- `notifications` rows are only ever written for the signed in user and for trips they are a member of at write time.
- The phone's read key cache is only ever merged (cached ∪ server ∪ queued), never replaced, so a read whose request lands after a refresh started is not un-read.
- Both new queries (`['reminder-settings']`, `['notification-reads']`) are in the offline cache roots and are refreshed by the sync tick, because saved queries do not refetch on their own.
- `travelMinutes` is `group` level and is never copied by `toPublicItinerary`.
- `mutedTripIds` never holds a trip you are not in (checked on PUT, cleaned on leave, remove and delete).

**Security model**:
- Settings and read records are private to their owner; every query filters by the session user's id, never an id from the request.
- Read writes check membership through the existing shared helper for the request's `tripId`; a failure refuses the whole request with 404 (the route turns the helper's 403 into 404), so a non member learns nothing.
- `travelMinutes` follows the item/booking rules: any member can read and edit; never public.
- No new public endpoint; the existing rate limits on signed in routes apply. No regulated data.

**Configuration required**: none (no new env vars, services, or keys).

**Critical test scenarios**:
- Happy path: a timed item at 10:30 with default settings shows at 10:00, badge 1, tapping it marks read and opens Plan on that day; a second device clears its badge after a sync tick. Verifies **AC-1**, **AC-6**, **AC-8**.
- Flight: a flight booking at 06:00 for which you are a traveller shows at 03:00; a companion not on it gets nothing. Verifies **AC-1**, **AC-2**.
- Moved item: read the 10:00 reminder, a companion moves the item to 11:00, a new unread reminder shows at 10:30. Verifies **AC-5**.
- Leave by: item at 10:30 with 45 min travel shows "Leave by 09:45" at 09:35; without travel time, none. Verifies **AC-4**, **AC-12**.
- Morning: on each trip day at 07:00 the summary shows the count and first timed entry; an empty day says "Nothing planned today"; gone after midnight. Verifies **AC-3**, **AC-5**.
- Offline: airplane mode, reminder still appears on time; mark read offline, reconnect, the read record reaches the server and the other device. Verifies **AC-9**.
- No end time: a booking at 07:00 with no end time shows its 06:30 reminder and drops at 07:00 (past), not 24 hours later. Verifies **AC-1**, **AC-5**.
- Mark all read across two trips: two requests, one per trip; a refused one (you were removed from that trip) drops silently with nothing in "Didn't sync". Verifies **AC-9**, **AC-14**.
- Toast once: three unread due reminders toast once as "3 reminders"; switching tabs and back does not toast them again. Verifies **AC-7**.
- Toasts: open the app with 3 unread due, one "3 reminders" toast; one more comes due while open, its own toast. Verifies **AC-7**.
- Night before: trip starts tomorrow (planning stage), 01:00 flight, 3 h lead: reminder shows at 22:00 today. Ended by hand trip: nothing. Verifies **AC-13**.
- Settings: never saved shows defaults; lead time 4 refused; saving offline shows the online only message; muting a trip removes all its reminders. Verifies **AC-10**, **AC-11**.
- Auth: POST reads for a trip you are not in gets 404 and writes nothing; PUT with a foreign trip in `mutedTripIds` saves with that id dropped, and the muted route for a foreign trip gets 404; after leaving a trip your read rows for it are gone and it is unmuted. Verifies **AC-14**.

## Build plan

Ordered as a Skateboard (the project default): the thinnest whole reminder first, from cached data, then settings, synced reads, and the other two types.

1. [x] Move the next start helper (`nextStartAfter`) and the per day list of timed starts out of `src/lib/today.ts` and `src/lib/plan.ts` into `shared/time.ts`, so the done rule can be called from `shared/`; Today and Plan import them from there with no behaviour change and their existing tests still pass. Satisfies **AC-1**, **AC-5**.
2. [x] `shared/reminders.ts`: `Reminder` type, `deriveReminders` and `nextDueAt` for the **before** type only, using hard coded `REMINDER_DEFAULTS` (in `shared/schema/reminder-settings.ts`), the recipient filter, done/past/completed rules checked at now (`isItemDone` with the item's next start from `shared/time.ts`), due times built from `startAt` with `toISOString()`, the window `min(dueAt + 24 h, the moment it is done or past)` and the key format; unit tests in `tests/reminders.test.ts`. Satisfies **AC-1**, **AC-2**, **AC-5**, **AC-13**.
3. [x] Phone side skateboard: `src/lib/reminders.ts` hook `useReminders()` that goes over the ids in the cached `['trips']` list, reads `['trip', id]` (members, `stageOverride`), `['items', id]` and `['bookings', id]` for each (skipping a trip not cached yet), ticks every 30 s and on focus, and keeps read keys in memory for now; `src/components/reminder-bell.tsx` (bell, badge, sheet grouped by trip, tap to open and mark read, Mark all read) placed beside `AccountMenu` in `src/routes/index.tsx`, `src/routes/_app/trips/index.tsx`, `src/routes/_app/trips/all.tsx`, and in the trip page header; open and arrival toasts via the existing `toast`, remembering toasted keys for the page load. Add `validateSearch` for `?day=` on the plan route and `?booking=` on the tickets route (the latter opens `BookingDetailsSheet`) so a reminder can open its target. Satisfies **AC-6**, **AC-7**.
4. [x] Settings: `reminderSettings` collection with its index, `shared/schema/reminder-settings.ts` (zod, defaults), `server/reminders/settings.ts` and `server/routes/reminder-settings.ts` (GET, PUT that silently drops muted ids for trips you are not in, and the muted route with a member check), `['reminder-settings']` query added to the offline cache roots and refreshed on every sync tick, the Reminders sheet from the account menu (online only), Mute / Unmute in the trip menu (its own `PUT /api/reminder-settings/muted/:tripId`, online only), and `deriveReminders` reading the settings (switches, lead times, muted trips). Satisfies **AC-10**, **AC-11**.
5. [x] Synced read records: `notifications` indexes (unique `{ ownerId, dedupeKey }`, `{ ownerId, readAt }`, `{ tripId }`, TTL), `server/notifications/reads.ts` and `server/routes/notifications.ts` (GET window, POST idempotent upsert with membership check), `['notification-reads']` query added to the offline cache roots in `offline-cache.ts` and refreshed at the end of each `syncOnce` tick and on focus (merged as cached ∪ server ∪ queued, never replaced), the route turning the membership helper's 403 into 404, the offline queue changes (`scope` on `OfflineDef` used by `sendChange` and `retryFailed`, `onRefused: 'silent'` for 403, 404 and 422, left out of `useWaitingCount`), and the mark read mutation through `defineOffline` with scope `{ id: 'notifications' }`, one request per trip in chunks of 100 or fewer, with an optimistic add to the cached keys. Satisfies **AC-8**, **AC-9**.
6. [x] Cleanup: register `notifications` in the trip cascade's `COLLECTIONS` list (trip scoped, personal) so `deleteTripCascade` deletes its rows, and `$pull` the trip from every `reminderSettings.mutedTripIds` inside the same transaction; `removeMemberCleanup` explicitly deletes that user's rows for the trip and pulls it from their muted list. Satisfies **AC-14**.
7. [x] Travel time: `travelMinutes` in `shared/schema/item.ts`, `item-api.ts`, `booking.ts`, `booking-api.ts` (level `group`), the API create/patch paths, optimistic builders, edit clash fields, and an optional "Travel time (minutes)" field in `item-sheet.tsx` and `booking-sheet.tsx`; confirm `toPublicItinerary` leaves it out. Satisfies **AC-12**.
8. [x] Morning summary and leave by in `deriveReminders` (`LEAVE_HEADS_UP_MIN = 10`, morning `expiresAt` = end of IST day, same done and past exclusions as the before type), their texts (count items starting that day plus your bookings, first = earliest start by `compareTimeline`, names from `title`) and tap targets, plus unit tests. Satisfies **AC-3**, **AC-4**.
9. [x] Route checks in `scripts/check-reminders.ts` (settings defaults and validation, reads idempotency, membership refusal, cleanup on leave and delete) and `tests/reminders.test.ts` additions for every critical scenario above. Satisfies **AC-1** to **AC-14**.

## Consequences

**Positive**:
- Reminders work with no signal, the moment they are due, with no scheduler, no push service, and no new env vars.
- One shared rule set (`shared/reminders.ts`, `shared/time.ts`) that a later push feature can run on the server unchanged.
- Very little new server state: one settings document per person and one small row per reminder read, auto deleted after 90 days.

**Negative / tradeoffs**:
- Nothing reaches you while the app is closed; a reminder is only as good as how often you open the app. This is the explicit tradeoff of deferring push.
- A trip whose full data is not yet on this phone (never synced here) produces no reminders until it syncs.
- The phone clock decides when a reminder is due; a wrong phone clock gives wrong timing.
- Each device computes its own list, so for up to one sync tick two devices can disagree on what is read.
- The leave by alert is only as good as the typed travel time; nobody checks it against real traffic.

**Neutral**:
- Spec 0002's reserved `{ dedupeKey }` unique index becomes `{ ownerId, dedupeKey }`, and `notifications.tripId` is always set for these types.
- The `travelMinutes` field adds one optional field to two existing collections; old documents read it as `null` (no migration).
- The offline queue gains an optional per change `scope` and a silent drop option; existing trip scoped changes behave exactly as before.
- The plan and tickets pages gain `?day=` and `?booking=` page parameters, usable for any link into them.
- The scope's "Done when" for #12 changes from phone push to the in app list.

## Follow-up

- [ ] Phone push (reminders with the app closed, including iPhone after install) stays deferred: it needs an exact minute timer outside Vercel's daily job, VAPID keys, push subscriptions, and the service worker switched to `injectManifest` (spec 0001). Reuse `shared/reminders.ts` on the server when it comes.
- [ ] "Companion changed the plan" alerts were left out of this release; they need server side change events and fit naturally with push.
- [ ] Live route travel times (a routing service with your location) as an upgrade to the typed `travelMinutes`.
- [ ] Spec 0002's index list for `notifications` should note the change to `{ ownerId: 1, dedupeKey: 1 }` (run `/sync`).
- [ ] Spec 0010 follow-up: when `deriveReminders` needs Next up ordering, import `compareTimeline` and `isItemDone` from `shared/`; move any piece of `src/lib/today.ts` it needs into `shared/` rather than copying it.
