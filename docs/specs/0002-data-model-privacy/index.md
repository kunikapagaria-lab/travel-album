# 0002. Data model and privacy levels for Trip Album

**Date**: 2026-11-30
**Status**: Accepted

## Summary

This spec fixes the shape of every record Trip Album stores, online in MongoDB and on your device in Dexie, for all seven releases. Each field has a fixed privacy level (private, group, or public) written next to its schema, so the public share page can only ever be built from public fields, and private records can only be read through one scoped accessor. Trips hold their members, day titles and categories inside them; items, bookings, contacts and later lists and expenses are their own collections, each tied to a trip. Building this feature produces the shared Release 1 schemas, the membership and scoping checks, the public projection and the indexes; later releases add their own schemas from the shapes written here.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a trip member, I want the trip and its plan to load for me and nobody outside the group, so that our plans stay ours.
- As a member, I want my personal packing items and to dos to stay mine, even from my companions.
- As the trip owner, I want the public share page built only from fields that are safe for strangers, so that tickets, numbers, addresses and money never leak.
- As the builder, I want every later release to slot into this model without reshaping Release 1 records, so that I never migrate live trips.

**Acceptance criteria**:
- **AC-1**: Every Release 1 record (trip with members, former members, day details and categories; itinerary item; booking of each of the 7 types; attachment; contact) has a Zod schema in `shared/` and a typed MongoDB collection. A document that breaks a rule is rejected: a day not in `YYYY-MM-DD` form, an end day before the start day, an item day outside the trip dates, a `startAt` whose India date differs from `startDay`, an `endAt` without `startAt` or whose India date differs from `endDay`, money not in canonical `x.yy` form, a currency outside the allowlist, a phone not in E.164 form, an unknown booking type, a text field over its cap.
- **AC-2**: `requireTripMember(userId, tripId)` returns the trip to a member, throws `403 forbidden` to a signed in non member, and `404 not_found` when the trip does not exist. With `{ role: 'owner' }` it throws `403` to an editor.
- **AC-3**: `listMyTrips(userId)` returns only trips whose `members` include that user.
- **AC-4**: Every field of every Release 1 document has a privacy level, checked by the compiler: adding a field without a level fails `pnpm typecheck`. Fields that mix levels (`days`, `place`, `from`, `to`) carry nested levels, and `estimatedCost` has the level `public_if_costs`.
- **AC-5**: `toPublicItinerary(...)` returns a snapshot in which every leaf value sits at a path whose level is `public` (or `public_if_costs` with costs on); a test walks the snapshot and checks each path against the privacy maps. It never contains a booking reference, seat, price, provider, details, travellerIds, notes, place addresses or pins, contacts, phone numbers, attachments, invite token, member or publisher IDs, emails, or expenses. Hidden items and bookings are absent. The public read of a shared itinerary returns only `{ snapshot, publishedAt }`.
- **AC-6**: Changing trip dates in `trim` mode moves every item that starts outside the new dates to Not scheduled (`startDay`, `endDay`, `startAt`, `endAt` cleared), clamps an item that runs past the new end (`endDay` set to the new end, or null if that equals `startDay`, and `endAt` cleared), removes `days` entries outside the new dates, clears contact day links to removed days, and deletes no item. In `shift` mode, items, their times, `days` entries and contact day links move by the same number of days as the start date, then the trim rules apply. Bookings never move.
- **AC-7**: `deleteTripCascade(tripId)` removes the trip and every record in every trip scoped collection in one MongoDB transaction, and returns the R2 prefix `trips/{tripId}/` so every object under it (confirmed or not) is deleted afterwards. A check fails if a trip scoped collection is missing from the registry.
- **AC-8**: `pnpm db:indexes` creates the Release 1 indexes; running it a second time changes nothing.
- **AC-9**: Each later release collection (packing items, to dos, packing templates, expenses, settlements, shared itineraries, notifications, device photos and albums) has its core shape, scoping key, privacy levels and indexes defined here, and none of them needs a change to a Release 1 field.
- **AC-10**: Records in personal collections are read and written only through `tripScope(userId, trip)`, which always adds `tripId` and, for personal collections, `ownerId ∈ {null, userId}`. A check fails if a personal collection's raw handle is used outside `server/membership.ts`.
- **AC-11**: Removing a member, or a member leaving, in one update removes them from `members`, adds `{ userId, name, leftAt }` to `formerMembers`, and resets `inviteToken` on removal (so the old link no longer works for them); then `removeMemberCleanup` drops them from `bookings.travellerIds` (a booking left empty gets all current members).
- **AC-12**: Joining by invite, adding a member and handing over ownership are single conditional updates: two joins at the same moment never produce a duplicate member, more than 20 members, or a trip with no owner or two owners.

## Decision

**Chosen option**: Option 1: Trip as the aggregate (members, day details, categories embedded), one collection per record type, privacy fixed per field in the shared schema.

Model the trip as one document that owns its members and small settings, give every other record type its own trip scoped collection, classify each field's privacy level beside its Zod schema, and route every trip scoped and personal read through one membership module.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`) · `mongodb-query-optimizer` (`mongodb/agent-skills`, `.claude/skills/mongodb-query-optimizer/`)

**Decisions made in design** (pick, why, runner up):
- **Invite link visibility**: the token is `group` level, so any member can copy and share the link; only the owner resets it, and removing a member resets it automatically. Runner up: owner only.
- **Item order key**: `fractional-indexing` package (string keys that sort between two neighbours, no renumbering). Safe for edits made offline at the same time. Runner up: integers with gaps.
- **Done state**: a tri state `doneOverride` (`'done' | 'not_done' | null`), because "anyone can undo" must be able to mark a time passed item as not done. Runner up: a boolean that cannot express "follow the clock".
- **Stage override**: the effective stage is the later of the override and the computed stage, so "start early" and "end early" work, and a trip always reaches `completed` after its end date. Runner up: a sticky override someone must clear.
- **Equal splits are stored as shares**: an expense always stores `shares[]`, so a later member joining never changes an old expense. The rounding remainder goes 0.01 at a time to the earliest listed members. Runner up: compute on read, which drifts when members change.
- **Currencies**: an allowlist of currencies with 2 decimal places (`shared/currency.ts`, default `INR`), locked once any amount exists in the trip. Runner up: store a decimal scale per trip, which complicates every money helper.
- **Phone normalization**: a small own helper in `shared/phone.ts`. Runner up: `libphonenumber-js`, about 80 KB for formatting you do not need.
- **Replayed creates after a delete**: accepted for now (a create replayed from an offline queue after a companion deleted the record brings it back). A later `deletedIds` list with a time limit can stop this without changing any field. Runner up: build that list now.
- **Tests**: Vitest, installed now since this is the first feature that needs it (spec 0001 said "when first needed"). Database checks run against a throwaway database on the same Atlas cluster, never the real one.

## Feature design

### Conventions for every record

- `_id`: UUIDv7 string made on the device (spec 0001). Users are referenced by Better Auth's user ID **as a string**; if the adapter stores `user._id` as an ObjectId, its hex string is used everywhere in app records (#5 confirms before any trip is written).
- Days are `YYYY-MM-DD` strings (India dates). Exact times are UTC ISO strings (`toISOString()`), shown in India time (spec 0001).
- Money is a decimal string in canonical form `^\d{1,9}\.\d{2}$` (`"100.00"`, never `"100"` or `"100.5"`). Input may omit decimals; the schema normalizes it on write. All math goes through `big.js` helpers in `shared/money.ts`; never `Number` arithmetic.
- Shared records carry `createdAt`, `updatedAt` (server set, ISO), `createdBy`, `updatedBy` (user IDs). No version counter.
- **Edits are partial**: every update sends only the changed fields, and the server applies them with `$set` per field (never a whole document replace). Last write wins per field, on the server set `updatedAt`.
- Deletes remove the document (no tombstones).
- A place is `{ name: string(1..120), address?: string(≤300), lat?: number, lng?: number, mapsUrl?: url }`; `lat` and `lng` are both set or both absent. Maps opens by pin if set, else by searching `name + address`. Only `name` is ever public.
- Text caps: names and titles 120 characters, short fields (reference, seat, provider) 60, list item text 200, notes and tips 5,000.
- Zod in the API is the only shape check; no MongoDB `$jsonSchema` validators.

### Privacy levels

Levels, written as a map beside each schema in `shared/`:

| Level | Who sees it |
|---|---|
| `private` | Only the record's `ownerId` (personal packing items and to dos, templates, notifications, everything on the device) |
| `group` | Every member of the trip |
| `public` | Anyone, but only through a published `sharedItineraries` snapshot |
| `public_if_costs` | Public only when the owner turns on costs for the share page; otherwise group |

`PrivacyMap<T>` requires a level for every key of `T`; an object field may instead carry a nested map (for example `days: { '*': { title: 'public', note: 'group' } }`, `place: { name: 'public', '*': 'group' }`). A collection is either **personal capable** (has `ownerId`; when set, the whole record is private) or **shared** (fields are group or public). Live trip data is never served publicly; only `toPublicItinerary` copies public fields into a snapshot, by allowlist.

### Data model sketch: online (MongoDB)

Collection names are camelCase plural. Fields marked **P** are public; every other field of a shared record is group level.

**`user`, `session`, `account`, `verification`** (Release 1, managed by Better Auth): name, email, image. No extra profile fields. Current members' name, image and email are shown to their trip group (never public), read from `user` by the IDs in `trips.members`.

**`trips`** (Release 1; budget from Release 5)

| Field | Type | Req | Level |
|---|---|---|---|
| `_id` | uuid | yes | group |
| `name` | string ≤120 | yes | **P** |
| `destinations` | string[] (≤20, each ≤120) | yes (may be empty) | **P** |
| `startDay`, `endDay` | day | yes | **P** |
| `currency` | code from the 2 decimal allowlist, default `INR`; locked once any money value exists in the trip | yes | group (published only with costs) |
| `cover` | preset key (list owned by the design system, #4) | yes | **P** |
| `members` | `{ userId, role: 'owner' \| 'editor', joinedAt }[]` (1..20) | yes | group |
| `formerMembers` | `{ userId, name, leftAt }[]` | yes (may be empty) | group |
| `inviteToken` | base64url, 32 random bytes | nullable | group |
| `days` | object keyed by day inside the trip dates: `{ title?: ≤120, note?: ≤5,000 }` | yes (may be empty) | title **P**, note group |
| `categories` | `{ id: uuid, name: ≤40, icon: string }[]` (≤30) | yes | **P** |
| `stageOverride` | `'planning' \| 'live' \| 'completed'` | nullable | group |
| `budget` | `{ total?: money, byCategory: Partial<Record<SpendCategory, money>> }` | optional (Release 5) | group |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | group |

New trips start with categories activity, meal, stay, transfer. Any member can add one.

**`items`** (Release 1)

| Field | Type | Req | Level |
|---|---|---|---|
| `tripId` | uuid → trips | yes | group |
| `title` | string ≤120 | yes | **P** |
| `categoryId` | uuid → `trips.categories[].id` | nullable | **P** (published as the category name) |
| `startDay` | day inside the trip dates | nullable (null = Not scheduled) | **P** |
| `endDay` | day > startDay, inside the trip dates (null = single day) | nullable | **P** |
| `startAt` | ISO moment | nullable | **P** |
| `endAt` | ISO moment ≥ startAt; only when `startAt` is set | nullable | **P** |
| `sortKey` | fractional index string, ordering untimed items within `startDay` | yes | group |
| `place` | place | nullable | name **P**, rest group |
| `notes` | string ≤5,000 | yes (may be empty) | group |
| `publicTip` | string ≤5,000 | nullable | **P** |
| `estimatedCost` | money | nullable | `public_if_costs` |
| `doneOverride` | `'done' \| 'not_done'` | nullable | group |
| authorship and timestamps | | yes | group |

**`bookings`** (Release 1)

| Field | Type | Req | Level |
|---|---|---|---|
| `tripId` | uuid → trips | yes | group |
| `type` | `flight \| train \| bus \| hotel \| car_rental \| event \| other` | yes | **P** |
| `title` | string ≤120 (e.g. "BLR to COK") | yes | group |
| `provider` | string ≤60 (airline, hotel chain) | nullable | group |
| `reference` | string ≤60 (PNR, booking ID) | nullable | group |
| `startDay` | day (may fall outside the trip dates) | yes | **P** |
| `endDay` | day > startDay (null = single day) | nullable | **P** |
| `startAt` | ISO moment | nullable | **P** |
| `endAt` | ISO moment ≥ startAt; only when `startAt` is set | nullable | **P** |
| `from`, `to` | place | nullable | name **P**, rest group |
| `seat` | string ≤60 | nullable | group |
| `price` | money | nullable | group |
| `notes` | string ≤5,000 | yes (may be empty) | group |
| `travellerIds` | user IDs of current members, ≥1 (default: all members); the server silently drops IDs that are not current members | yes | group |
| `details` | per type, below | yes | group |
| authorship and timestamps | | yes | group |

`details` by `type` (all fields optional strings ≤60 unless noted):
- `flight`: `airline`, `flightNumber`, `fromTerminal`, `toTerminal`, `gate`, `cabinClass`
- `train`: `trainNumber`, `trainName`, `coach`, `travelClass`
- `bus`: `operator`, `busNumber`, `boardingPoint`
- `hotel`: `roomType`, `guests` (integer 1..20). Check in is `startAt` (or `startDay`), check out is `endAt` (or `endDay`), the hotel is `from`.
- `car_rental`: `company`, `carModel`. Pickup is `from`, drop off is `to`.
- `event`: `venue`, `section`, `row`
- `other`: no extra fields

**`attachments`** (Release 1)

| Field | Type | Req | Level |
|---|---|---|---|
| `tripId` | uuid → trips | yes | group |
| `parent` | `{ kind: 'booking', id: uuid } \| { kind: 'trip' }` | yes | group |
| `r2Key` | `trips/{tripId}/{_id}` | yes | group |
| `fileName` | string ≤200 | yes | group |
| `contentType` | allowlist from spec 0001 (PDF, JPEG, PNG, WebP, HEIC) | yes | group |
| `size` | integer bytes ≤10 MB | yes | group |
| `createdAt`, `createdBy` | | yes | group |

Attachments are never public. Deleting a booking deletes its attachment records in the same write and their R2 objects best effort after.

**`contacts`** (Release 1)

| Field | Type | Req | Level |
|---|---|---|---|
| `tripId` | uuid → trips | yes | group |
| `name` | string ≤120 | yes | group |
| `role` | `driver \| hotel \| guide \| emergency \| other` | yes | group |
| `phone` | E.164 (`+919876543210`) | yes | group |
| `hasWhatsApp` | boolean | yes | group |
| `notes` | string ≤5,000 | yes (may be empty) | group |
| `link` | `{ kind: 'day', day } \| { kind: 'booking', id } \| { kind: 'item', id }` | nullable | group |
| authorship and timestamps | | yes | group |

Contacts are never public.

**Later release collections (core shape fixed now; their feature specs add detail)**

| Collection | Release | Core fields | Scoping and level |
|---|---|---|---|
| `packingItems` | 4 | `tripId`, `ownerId?`, `text ≤200`, `section? ≤40`, `assigneeId?`, `packed: boolean`, `packedBy?`, `sortKey` | personal capable. `ownerId` null: group (shared list). Set: private, and `assigneeId` must be null or the owner. |
| `todos` | 4 | `tripId`, `ownerId?`, `text ≤200`, `notes`, `dueDay?`, `assigneeId?`, `done: boolean`, `doneBy?`, `sortKey` | personal capable, same rule |
| `packingTemplates` | 4 | `ownerId`, `name ≤60`, `items: { text ≤200, section? ≤40 }[]` (≤300) | private to the owner, not trip scoped. Built in templates (Beach, Trek, International) are static data in `shared/templates.ts`, not rows. |
| `expenses` | 5 | `tripId`, `title ≤120`, `amount: money > 0`, `category: SpendCategory`, `paidBy`, `day`, `notes`, `splitMode: 'equal' \| 'exact'`, `shares: { userId, amount }[]` | group; never public. `sum(shares) = amount` exactly. `paidBy` and share users may be former members. |
| `settlements` | 5 | `tripId`, `fromUserId`, `toUserId`, `amount: money > 0`, `settledAt` | group |
| `sharedItineraries` | 7 | `tripId` (unique), `slug?` (base64url, 16 random bytes; null when unpublished), `publishedAt?` (null = draft), `publishedBy?`, `hiddenItemIds[]`, `hiddenBookingIds[]`, `showCosts: boolean`, `snapshot?` | group, except the public read returns only `{ snapshot, publishedAt }` by slug. Hide choices live here from the first preview (a draft). Unpublishing clears `slug`, `snapshot`, `publishedAt`; the document stays. |
| `notifications` | 3 | `ownerId`, `tripId?`, `type`, `data: object`, `dedupeKey` (unique, e.g. `type:refId:day`), `createdAt`, `readAt?` | personal capable (always set), private; trip scoped when `tripId` is set (deleted with the trip). Expire 90 days after `createdAt`. |

`SpendCategory` is the fixed list `stay | travel | food | activities | shopping | other`, separate from item categories.

**Public snapshot shape** (`sharedItineraries.snapshot`, built only by `toPublicItinerary`):
```ts
{
  trip: { name, destinations, startDay, endDay, cover },
  days: Array<{
    day: string, title?: string,
    entries: Array<
      | { kind: 'item', title, category?: string, startDay, endDay?, startAt?, endAt?,
          placeName?: string, publicTip?: string, estimatedCost?: string }
      | { kind: 'booking', type: BookingType, startDay, endDay?, startAt?, endAt?,
          fromName?: string, toName?: string }
    >
  }>,
  currency?: string   // only when showCosts
}
```
Placement rules (the same for the share page #19 and the PDF #20): one `days` entry per trip date; a spanning item or booking appears on every day it covers; Not scheduled items and bookings outside the trip dates are left out; hidden IDs are left out; entries in a day are ordered by the timeline rule (below).

### Data model sketch: on the device (Dexie, Release 6)

Database `trip-album`, never uploaded, all private:

| Table | Key | Fields |
|---|---|---|
| `photos` | `id` (uuidv7) | `userId`, `tripId`, `day?`, `itemId?`, `blob`, `mimeType`, `takenAt?`, `addedAt`, `caption ≤500`, `favorite` |
| `albums` | `[userId+tripId]` | `coverPhotoId?`, `tripName`, `startDay`, `endDay` |

`userId` keeps two accounts on one phone apart. `albums` keeps the trip's name and dates, copied when the album is created and refreshed every time the trip loads successfully, so the app can say which album it means once the trip is gone. When the API answers 403 or 404 for an album's trip (deleted, left, or removed), the app asks: delete the album, or export it first (#17). It never deletes photos on its own. If an item is deleted, its photos stay on their day.

### State transitions

**Trip stage**: order `planning < live < completed`. With `today` = the current date in `Asia/Kolkata`, the computed stage is `planning` before `startDay`, `live` from `startDay` to `endDay`, `completed` after `endDay`. The effective stage is the later of `stageOverride` (when set) and the computed stage.

**Item done**: `doneOverride = 'done'` is done; `'not_done'` is not done; `null` follows the clock: a timed item is done once `endAt ?? startAt` is before now; an untimed scheduled item is done once `endDay ?? startDay` is before today; a Not scheduled item is not done. (Refined by [spec 0010](../0010-today-view-trip-stages.md), AC-8: a timed item without `endAt` stays "Now" until the next timed entry that day starts, or its last day ends.)

**Booking past**: a booking is past once `endAt ?? startAt` is before now, or, without times, once `endDay ?? startDay` is before today. "Next ticket" for a user is the earliest booking (by `startAt`, else `startDay`) that is not past and lists them in `travellerIds`.

**Membership**: join by invite as `editor` → owner may hand over ownership (one update: new owner becomes `owner`, previous owner becomes `editor`) → leave or be removed (moved to `formerMembers`; removal resets the invite token). The owner cannot leave until they hand over; an owner who is the last member can only delete the trip. A former member can rejoin only with a current link.

### API surface

This feature adds no HTTP routes; each record's routes come with its own feature (#6, #7, #8, #9). It adds the internal modules every route uses:

| Module / function | Signature | Returns | Auth | Key errors |
|---|---|---|---|---|
| `shared/schema/*.ts` | Zod document schemas + inferred types + privacy maps for trip, item, booking, attachment, contact | types | n/a | Zod issues → `400 validation_error` with `fields` |
| `shared/money.ts` | `money` schema (normalizes to `x.yy`), `addMoney`, `sumMoney`, `splitEqual(amount, userIds)` | decimal strings | n/a | invalid string |
| `shared/currency.ts` | 2 decimal currency allowlist, default `INR` | codes | n/a | unknown code |
| `shared/phone.ts` | `normalizePhone(input, defaultCountry = '+91')` | E.164 or error | n/a | not a valid number |
| `shared/time.ts` | `istDayOf(iso)`, `todayIst(now)`, `tripStage(trip, now)`, `isItemDone(item, now)`, `isBookingPast(booking, now)`, `compareTimeline(a, b)` | day, stage, boolean, order | n/a | none |
| `server/collections.ts` | typed `Collection<Doc>` per shared collection + `tripScopedCollections` registry `{ name, personal: boolean }[]` | collections | server only; personal collections are not exported | none |
| `server/membership.ts` | `requireTripMember(userId, tripId, opts?: { role?: 'owner' })` | `TripDoc` | caller passes the session user | 404 `not_found`, 403 `forbidden` |
| `server/membership.ts` | `listMyTrips(userId)` | `TripDoc[]` by `startDay` desc | session user | none |
| `server/membership.ts` | `tripScope(userId, trip)` → `find`, `findOne`, `insertOne`, `updateOne`, `deleteOne` on trip scoped collections, adding `tripId` (and the `ownerId` rule for personal ones) | results | after `requireTripMember` | 403 when writing another user's private record |
| `server/membership.ts` | `memberProfiles(trip)` | `{ userId, name, image, email, role, former: boolean }[]` from `user` + `formerMembers` | after `requireTripMember` | none |
| `server/membership.ts` (used by #6) | `getInvitePreview(token)`, `joinByInvite(userId, token)`, `removeMember(tripId, userId, by)`, `leaveTrip(tripId, userId)`, `handOverOwnership(tripId, toUserId)` | preview `{ name, startDay, endDay, cover, memberCount }` / updated trip | signed in; owner for remove and hand over | 404 bad token, 409 full or already a member, 403 |
| `server/trips/reschedule.ts` | `rescheduleForNewDates(tripId, newStartDay, newEndDay, mode: 'trim' \| 'shift')` | counts of items moved and cleared | caller checked membership | 400 if `endDay < startDay` or > 60 days |
| `server/trips/cascade.ts` | `deleteTripCascade(tripId)`, `removeMemberCleanup(tripId, userId)` | R2 prefix to delete / void | caller checked owner | transaction error → 500, nothing deleted |
| `server/public/itinerary.ts` | `toPublicItinerary(trip, items, bookings, { hiddenItemIds, hiddenBookingIds, showCosts })` | snapshot | pure; any member may call it for preview and PDF; storing a snapshot is owner only (#19) | none |

`requireTripMember` reads with one query, `trips.findOne({ _id: tripId })`, then checks `members` in code, so it can tell 404 from 403. The invite preview is the one trip read that does not go through it, and it returns only the fields listed above.

### Value sourcing

| Action | Value | Source |
|---|---|---|
| Membership check | caller's user ID | Better Auth session (spec 0001; wired by #5) |
| Membership check | member and role | `trips.members[]` |
| List my trips | the trips | `trips` where `members.userId = userId` |
| Member names and pictures | name, image, email | `user` by `trips.members[].userId`; former members from `trips.formerMembers[].name` |
| Former member in expenses | name | `trips.formerMembers[]` by user ID |
| Trip stage | today | `now` (server or device clock) converted to `Asia/Kolkata` (spec 0001) |
| Trip stage | stage | later of `stageOverride` and the computed stage from `startDay`, `endDay`, today |
| Item done | done | `doneOverride`, else `endAt ?? startAt` vs now, else `endDay ?? startDay` vs today |
| Next ticket | the booking | earliest not past booking listing the user in `travellerIds` |
| Item in timeline | its days | `startDay` through `endDay ?? startDay` |
| Booking in timeline | its days | `startDay` through `endDay ?? startDay` (hotel: check in day, nights between as "Staying at", check out day) |
| Timeline order | position | timed entries by `startAt`; untimed entries after the timed ones, items by `sortKey` then bookings; ties by `_id` |
| Category shown | name and icon | `trips.categories[]` by `items.categoryId`; missing id shows no category |
| Days of the trip | list of days | every date from `startDay` to `endDay`; title and note from `trips.days[day]` |
| Bookings outside trip dates | section | `bookings.startDay` outside `[trip.startDay, trip.endDay]` shows under "Outside trip dates" |
| Public snapshot | each field | fields whose level is `public` (or `public_if_costs` with costs on); `category` from the trip's category name; `placeName`, `fromName`, `toName` from `place.name`, `from.name`, `to.name` |
| Public snapshot | costs and currency | `items.estimatedCost`, `trips.currency`, only when `showCosts` |
| Equal split | each share | `splitEqual(amount, userIds)`: floor to 2 decimals, remainder 0.01 at a time to the earliest listed users |
| Phone | stored number | `normalizePhone(input)` (rules under invariants) |
| Album trip label | name and dates | `albums.tripName/startDay/endDay`, refreshed from the trip on each successful load |

### Key invariants

- Every trip scoped read or write goes through `requireTripMember` and then `tripScope`; personal collections are reachable only through `tripScope`. The invite preview is the only exception and returns public fields plus a member count.
- A trip has 1 to 20 members, exactly one `owner`, no user twice. Join is `updateOne({ _id, inviteToken, 'members.userId': { $ne: uid }, 'members.19': { $exists: false } }, { $push })`; hand over is one update with array filters.
- `endDay ≥ startDay` for a trip, at most 60 days. Item days lie inside the trip dates; booking days may lie outside.
- For items and bookings: `endDay` is null or after `startDay` (a single day is always `endDay = null`); `startAt` set means `startDay = istDayOf(startAt)`; `endAt` is set only with `startAt`, `endAt ≥ startAt`, and `istDayOf(endAt) = endDay ?? startDay`.
- An item with `startDay = null` has `endDay`, `startAt` and `endAt` null (Not scheduled).
- `trips.days` keys lie inside the trip dates.
- `items.categoryId` is null or an id in its trip's `categories`. Deleting a category sets `categoryId` to null on its items in the same request.
- `bookings.travellerIds` holds only current members and at least one; IDs of non members in a write are dropped silently, not rejected (so replayed offline edits do not get stuck).
- `contacts.link` points to a day inside the trip or a record in the same trip; deleting that record, or a date change that removes the day, sets `link` to null.
- Every money value is canonical `x.yy`; sums use `big.js`; `sum(expense.shares) = expense.amount`. `currency` cannot change once any `estimatedCost`, `price`, budget or expense exists in the trip.
- Phone normalization: remove spaces, dashes, dots and brackets; a leading `00` becomes `+`; a number starting with `+` keeps its country code; otherwise strip a leading `0`, `91` or `0091` when 10 digits remain and add `+91`; the result must be `+` followed by 8 to 15 digits.
- Every trip scoped collection is listed in `tripScopedCollections`; `deleteTripCascade` deletes from each in one transaction, then the caller deletes everything under the R2 prefix `trips/{tripId}/` (confirmed and unconfirmed uploads alike).
- Leaving or removal: the member moves to `formerMembers` in one update (removal also resets `inviteToken`); `removeMemberCleanup` then pulls them from `bookings.travellerIds` (a booking left empty gets all current members); later releases add: delete their private packing items and to dos for the trip, clear `assigneeId` where it is them. Records they created stay; expenses and settlements keep their ID and show their `formerMembers` name.
- Public data is produced only by `toPublicItinerary`, which copies by allowlist from the privacy maps, never by deleting fields from a full document. The public read returns only `{ snapshot, publishedAt }`.
- Limits per trip: 20 members, 60 days, 500 items, 200 bookings, 100 attachments (10 MB each), 200 contacts, 30 categories. Over a limit: `409 conflict` with a clear message.

### Indexes (Release 1, in `scripts/db-indexes.ts`)

| Collection | Index | Why |
|---|---|---|
| `trips` | `{ 'members.userId': 1, startDay: -1 }` | my trips, newest first |
| `trips` | `{ inviteToken: 1 }` unique, partial where `inviteToken` is a string | join by link |
| `items` | `{ tripId: 1, startDay: 1 }` | a trip's items by day |
| `bookings` | `{ tripId: 1, startDay: 1 }` | a trip's bookings by day |
| `attachments` | `{ tripId: 1, 'parent.kind': 1, 'parent.id': 1 }` | files of a booking or trip |
| `contacts` | `{ tripId: 1 }` | a trip's contacts |

Later releases add theirs: `packingItems` and `todos` `{ tripId: 1, ownerId: 1 }`; `packingTemplates` `{ ownerId: 1 }`; `expenses` `{ tripId: 1, day: 1 }`; `settlements` `{ tripId: 1 }`; `sharedItineraries` `{ slug: 1 }` unique partial (string) and `{ tripId: 1 }` unique; `notifications` `{ ownerId: 1, createdAt: -1 }`, `{ dedupeKey: 1 }` unique, `{ tripId: 1 }`, and a TTL index on `createdAt` (90 days). Better Auth's own indexes come from its adapter or #5.

### Security model

- Members (owner or editor) read and write all group data of their trip. Owner only: delete the trip, remove members, hand over ownership, reset the invite token, publish or unpublish the share page.
- Any signed in user holding the current invite token can see the invite preview and join as editor (until the 20 member cap). Removing a member resets the token, so a removed member cannot rejoin with the old link.
- Private records (`ownerId` set) are readable and writable only by their owner, even by other members of the same trip, enforced by `tripScope`.
- Public: only `sharedItineraries` `{ snapshot, publishedAt }`, by a 16 byte random slug, read only, no account. Live collections are never read for a public request.
- Photos and albums exist only on the device; no server code path reads or writes them.
- No regulated data. Phone numbers, emails and addresses are personal data kept group level and never public.

### Configuration required

None new. Database checks use the existing `MONGODB_URI` with a throwaway database name (`MONGODB_DB=travel_album_check_<random>`), dropped at the end.

### Critical test scenarios

- Happy path: create a trip with two members, items and bookings; a member loads it, `listMyTrips` returns it, `memberProfiles` names both, `toPublicItinerary` returns only public paths. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-5**.
- Date change: trim from 6 days to 4 with items on days 5 and 6, one item spanning days 3 to 5 with an `endAt`, a day 6 title and a contact linked to day 6: days 5 and 6 items become Not scheduled, the spanning item ends on day 4 with `endAt` cleared, the day 6 title and contact link are gone, nothing is deleted. Shift by 2 days moves items, times and titles together and leaves bookings alone. Verifies **AC-6**.
- Cascade: a trip scoped collection left out of the registry fails the check; a delete returns the trip's R2 prefix. Verifies **AC-7**.
- Auth/permission: a non member gets 403; an editor gets 403 with `{ role: 'owner' }`; a random ID gets 404; a member cannot read another member's private to do through `tripScope`; a removed member's old invite link answers 404. Verifies **AC-2**, **AC-10**, **AC-11**.
- Race: two `joinByInvite` calls for the same user at once leave one membership; a 20 member trip refuses a 21st. Verifies **AC-12**.
- Leak check: a booking with reference, seat, price and notes, an item with a full address, plus a contact and an attachment, produces a snapshot whose JSON contains none of those values, and the public read has no `publishedBy` or `tripId`. Verifies **AC-5**.

## Build plan

Skateboard: the thinnest whole first (a trip, its members and items, checked end to end), then the remaining Release 1 records, then the safety nets.

1. [x] Add `big.js`, `fractional-indexing` and Vitest. Write the shared primitives in `shared/`: uuid, day, ISO moment, money (canonical, with helpers), currency allowlist, phone, place, text caps, the privacy levels and the `PrivacyMap<T>` type (with nested maps) that requires a level for every key, satisfies **AC-1**, **AC-4**
2. [x] Write the trip document schema (members, former members, days, categories) with its privacy map; `server/collections.ts` with the `trips` collection and the `tripScopedCollections` registry; `server/membership.ts` with `requireTripMember`, `listMyTrips`, `tripScope` and `memberProfiles`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-10**
3. [x] Add the membership mutations: `getInvitePreview`, `joinByInvite`, `removeMember`, `leaveTrip`, `handOverOwnership` as conditional updates, satisfies **AC-11**, **AC-12**
4. [x] Write the item schema with its time invariants and privacy map, the `items` collection, and `shared/time.ts` (`istDayOf`, `todayIst`, `tripStage`, `isItemDone`, `isBookingPast`, `compareTimeline`), satisfies **AC-1**, **AC-4**
5. [x] Write `rescheduleForNewDates` with `trim` and `shift` modes, satisfies **AC-6**
6. [x] Write the booking schema (all 7 types as a discriminated union, travellerIds filtering), attachment and contact schemas with privacy maps, and their collections, satisfies **AC-1**, **AC-4**, **AC-11**
7. [x] Write `deleteTripCascade` (returning the R2 prefix) and `removeMemberCleanup` over the registry, satisfies **AC-7**, **AC-11**
8. [x] Write `toPublicItinerary` by allowlist from the privacy maps, with the placement rules, satisfies **AC-5**
9. [x] Add the Release 1 indexes to `scripts/db-indexes.ts`, satisfies **AC-8**
10. [x] Add `pnpm test` (pure Vitest tests: schemas, time, money, phone, reschedule rules, projection leaf walk, registry completeness, no raw personal collection use outside `membership.ts`) and `pnpm check:db` (membership, scope, join races, cascade and index checks against a throwaway database, dropped afterwards), satisfies **AC-1** to **AC-8**, **AC-10** to **AC-12**
11. [x] Add short schema comments in `shared/schema/` naming the later release collections from this spec and their scoping keys, and the static built in templates placeholder in `shared/templates.ts`, so later features add them without touching Release 1 shapes, satisfies **AC-9**

## Consequences

**Positive**:
- One read gives a trip with its members, day titles and categories, and the same read is the membership check.
- The compiler forces a privacy level on every new field, the share page copies by allowlist, and private records have one access path, so a new field or route cannot leak by default.
- Later releases add collections and optional trip fields only; Release 1 records keep their shape.

**Negative / tradeoffs**:
- Members, day details and categories inside the trip document mean two people editing the same trip setting at once can overwrite each other. Targeted `$set`/`$push` updates keep this rare.
- Decimal strings need `big.js` for every sum and comparison, and MongoDB cannot add them without converting; Release 5 totals are computed in code.
- With no version counter, conflicts are last write wins per field on the server `updatedAt`; "someone changed this while you were offline" cannot be detected precisely.
- Hard deletes mean no undo and no "what was deleted since" feed; offline clients refetch whole lists, and a replayed create can bring back a record a companion deleted.
- Items and bookings can both span days, so the timeline and snapshot have span rules to display.
- Cascades, member cleanup and link clearing all live in API code, since MongoDB will not do them (the spec 0001 premise note).
- Only 2 decimal currencies are allowed, so a trip in Japan (yen) or Kuwait (dinar) cannot use its local currency until multiple currencies (deferred) are designed.

**Neutral**:
- `fractional-indexing` keys can grow long after many reorders in one spot; rebalancing a day's keys is a later, optional fix.
- The cover preset list is owned by the design system (#4); until it exists a few placeholder keys are enough.

## Follow-up

- [ ] #5 Sign in: pass the session user ID into `requireTripMember`; confirm Better Auth's collection names, indexes, and whether `user._id` is an ObjectId (then use its hex string in every app record) before any trip is written.
- [ ] #6 Trips and companions: input schemas, routes, invite UI, owner hand over, calling `rescheduleForNewDates` (let the user choose trim or shift), `deleteTripCascade` (then delete the R2 prefix), and `removeMemberCleanup`.
- [ ] #11 Offline: last write wins per field on server `updatedAt`; edits to deleted records answer 404 and the client drops them; replayed creates can resurrect deleted records (add a `deletedIds` list with a TTL if this bites).
- [ ] #19 Share link: photos on the share page would need uploading, which conflicts with "photos never leave the device"; decide there (likely leave them out, or an explicit per photo upload).
- [ ] #4 Design system: supply the trip cover preset list and category icons.
- [ ] Record the data conventions (IDs, days, canonical money, partial updates, privacy maps, `requireTripMember` and `tripScope` as the only access paths) in root `AGENTS.md` via `/audit` or `/sync`.
- [ ] `mongodb` and `mongodb-query-optimizer` skills are installed but not yet in an `AGENTS.md`; they belong in root `AGENTS.md` (the database touches every server file).
- [ ] The shared itinerary (spec 0024) is the one public view of a trip. A future itinerary PDF export (scope feature 20) should read the same snapshot and hide choices, so the page and the PDF cannot disagree.
