# 0006. Day by day itinerary

**Date**: 2026-12-01
**Status**: Accepted

## Summary

The Plan tab becomes the trip's itinerary: every day of the trip in one scrolling list, with a row of day chips at the top to jump around, and a "Not scheduled" ideas list at the end. Anyone in the group can add, edit, drag to reorder, and delete items (an activity, meal, stay, transfer, or a category they add), give each day a title and a note, and tap a place to open it in Google Maps. Companions see each other's changes when they come back to the app or after any save. Nothing new is stored: it uses the item and day records spec 0002 already defined, plus a small drag and drop library (dnd-kit) and a currency picker on the trip.

## Rationale

Reasoning and the options compared: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a trip planner, I want to see the whole trip day by day on my phone, so that I know what we're doing and when.
- As a companion, I want to add and fix items myself, without asking the organiser, so that planning is shared work.
- As a planner, I want to put untimed things in the order we'll do them, so that the day reads like a plan, not a pile.
- As a traveller, I want to tap a place and get directions, so that I don't retype it into a maps app.
- As a planner, I want a place to park ideas without a day yet, so that nothing gets lost while we decide.

**Acceptance criteria**:
- **AC-1**: The Plan tab shows one section per trip date, from `startDay` to `endDay`, in one scroll. Each section header shows "Day N", the date (e.g. "Fri 12 Dec"), the day title if set, and a "+" button; the header sticks to the top while its day scrolls. A row of day chips at the top jumps to a day. While the trip's stage is `live`, the tab opens scrolled to today (India date). A "Not scheduled" section with its own "+" follows the last day, always shown.
- **AC-2**: Within a day, items follow `compareTimeline` (spec 0002): timed items by `startAt`, shown as India time, then untimed items by `sortKey`. An item with an `endDay` appears on every day from `startDay` to `endDay`; on its first day it shows its time (if any), on later days it shows "Day 2 of 3" (and so on) in place of the time.
- **AC-3**: Tapping a day's "+" opens the item sheet with that day filled in. Only the title is required. The sheet has: title, category (with icons), day (any trip date or "Not scheduled"), an optional last day for items that span several days, an optional start time, a place (name, optional address, optional Google Maps link), notes, a public tip, and a rough cost in the trip's currency. Saving creates the item and it appears in the right day and place; a new untimed item goes to the end of its day's untimed items.
- **AC-4**: Tapping an item opens the same sheet filled in. Saving sends only the changed fields. Changing the day moves the item to the end of the new day's untimed items (or into time order if timed); a timed item whose day changes keeps its India clock time on the new day; a multi day item whose first day changes keeps its length (its last day moves by the same number of days), and a span that would end after the trip is refused with `400 validation_error` on the last day field.
- **AC-5**: Deleting an item (from the sheet, or the item's menu) removes it at once and shows a toast "Item deleted" with Undo for 6 seconds. Undo puts it back with the same id, all its fields, and the same `sortKey`.
- **AC-6**: Untimed items show a drag handle; timed items and the later days of a multi day item do not. Dragging reorders only within one day, or within Not scheduled. It works by touch, mouse, and keyboard (focus the handle, Space to lift, arrow keys to move, Space to drop, Escape to cancel), with spoken announcements for screen readers. The new order shows at once, stays after a reload, and is what companions see.
- **AC-7**: An item with a place shows the place name. Tapping it opens Google Maps in a new tab or the Maps app: the item's maps link if set, else `https://www.google.com/maps/search/?api=1&query=` with the name and address (comma joined, URL encoded). A maps link that is not `https` is refused with `400 validation_error`.
- **AC-8**: Tapping a day header's edit action opens a small sheet to set the day title (up to 120 characters, marked with the public globe) and note (up to 5,000 characters). The title shows in the header and the note under it. Clearing both removes that day's entry.
- **AC-9**: The category field lists the trip's categories with their icons, plus "New category", which asks for a name (up to 40 characters) and an icon, adds it to the trip for everyone, and selects it. A name that matches an existing one (ignoring case and spaces at the ends) is refused with `409 conflict`, and so is a 31st category.
- **AC-10**: Trip details (spec 0005's form) gets a currency picker from the allowlist in `shared/currency.ts`. Changing the currency is refused with `409 conflict` ("The currency is locked once a cost is entered") once any item in the trip has an `estimatedCost`. Rough costs show with the trip's currency code.
- **AC-11**: The itinerary reloads when you return to the app or tab and after every save you make. A companion's change shows after they save and you return to the app or reload.
- **AC-12**: The server checks every write with the shared schemas: title required, up to 120 characters; notes and tip up to 5,000; days inside the trip dates; last day after the first day; a start time only with a day; rough cost in canonical money form. A 501st item is refused with `409 conflict` and a clear message. Errors show next to the field in the sheet.
- **AC-13**: Every current member (owner or editor) can do everything in this feature. A non member gets `403`, a missing trip `404`, and an item id that does not belong to the trip in the path gets `404`. Losing access while on the Plan tab shows spec 0005's lost access screen.
- **AC-14**: Saving edits to an item a companion has deleted shows "Someone deleted this item" with "Save as new" (creates a new item from the sheet's current values) and "Discard" (closes the sheet). A reorder or delete of an item that is already gone just reloads the list quietly.
- **AC-15**: While the items load, day sections show skeleton rows. A trip with no items shows an empty state with "Add your first plan" that opens the sheet on day 1. An empty day shows "Nothing planned yet". While offline, saves and drags are blocked and show spec 0005's "You're offline. Connect to save." message. A failed reorder puts the item back where it was and shows an error toast.
- **AC-16**: Creating an item with an id that already exists in the same trip returns that item with `200` and changes nothing, so a double tap or a repeated Undo never makes a duplicate. An id that exists in another trip gets `409 conflict`.

## Decision

**Chosen option**: Option 1: All items loaded in one call, one shared item sheet, and server computed order keys.

Load the trip's items with one request, render the days in one scroll, write through small item routes under the trip that compute `startAt` and `sortKey` on the server, and reorder with dnd-kit using a "place between these two neighbours" call.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`)

**Decisions made in this spec** (pick, why, runner up):
- **Order key on the server.** The client sends the item's new neighbours (`beforeId`, `afterId`); the server reads their keys and computes the new one with `sortKeyBetween`. If the neighbours no longer sit next to each other in that day (a companion moved one), it falls back to the end of the day. Why: the server always works from current keys, so two people reordering never send a key built on stale data that `fractional-indexing` would throw on. Runner up: the client computes the key, which is simpler but breaks when its cached neighbours are out of date.
- **Start time as `HH:mm`, composed on the server.** Inputs carry `startTime` (India clock time); the server builds `startAt` from `startDay` and `startTime` in `Asia/Kolkata` with a shared helper. Why: changing only the day keeps the clock time with no extra client logic, and the `startAt` matches `startDay` invariant is enforced in one place. Runner up: the client sends `startAt`, which needs the client to rebuild it on every day change.
- **One list call, no pagination.** `GET` returns all of a trip's items. Why: spec 0002 caps a trip at 500 items, a few hundred KB at most, and the plan needs every item to lay out the days. Runner up: a page per day, which costs a request per scroll for no gain at this size.
- **Optimistic reorder only.** Drags update the cache at once and roll back on failure; other saves wait for the server with a busy button. Why: a drag that snaps back half a second later feels broken, while forms already wait. Runner up: optimistic everything, which needs rollback logic on every form.
- **Items query never stale.** `['items', tripId]` uses `staleTime: 0` so returning to the app always reloads it (TanStack Query's refetch on focus). Why: the app wide 30 second stale time would skip the reload that AC-11 promises. Runner up: polling, which you turned down.
- **Maps links must be `https`.** Checked in the item input schema. Why: a companion's link opens on your phone, so `javascript:` or other schemes must never get through. Runner up: allow any URL from Google hosts only, which is stricter but breaks short links like `maps.app.goo.gl` and other map sites.
- **Category names unique per trip** (case and spaces at the ends ignored). Why: two "Food" categories make the picker confusing. Runner up: allow duplicates.

## Feature design

**Data model sketch** (no new collections, no migration; shapes from spec 0002):

| Record | Key | Relationship | Fields this feature reads and writes |
|---|---|---|---|
| `trips` | `_id` uuid | root | `days[day]`: `{ title?: ≤120 (public), note?: ≤5,000 (group) }`, keys inside the trip dates; `categories[]`: `{ id: uuid, name: ≤40, icon }`, ≤30, names unique per trip; `currency`: allowlist code, locked once any item has `estimatedCost` |
| `items` | `_id` uuidv7, made by the client | N:1 `tripId` → `trips._id`; `categoryId` → `trips.categories[].id` (nullable) | `title` (req), `categoryId`, `startDay` (null = Not scheduled), `endDay` (null = single day), `startAt` (built from `startTime`), `sortKey` (req), `place` `{ name, address?, mapsUrl? }`, `notes`, `publicTip`, `estimatedCost`, authorship |

Not written by this feature: `items.endAt` (no end time for now), `items.doneOverride` (Today view, #10), `place.lat`/`place.lng` (no place search). Existing index `items { tripId: 1, startDay: 1 }` serves the list.

**State transitions**: an item moves between Not scheduled (`startDay` null) and scheduled (a trip date) by editing its day, and is moved to Not scheduled by a trip date trim (spec 0002, AC-6). No other states.

**API surface** (all under `/api/trips/:id`, Hono routes in `server/routes/items.ts` mounted from `tripRoutes`; every route signed in and calls `requireTripMember` first, then reads and writes only through `tripScope`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/items` | GET | none | `ItemView[]` (every item in the trip) | member | 403, 404 |
| `/items` | POST | `id`: uuid (req), `title` (req), `categoryId?`, `startDay?`, `endDay?`, `startTime?` `HH:mm`, `place?`, `notes?`, `publicTip?`, `estimatedCost?`, `sortKey?` (only for Undo) | `ItemView`, `201` new or `200` already exists here | member | 400 validation, 409 limit, 409 id in another trip |
| `/items/:itemId` | PATCH | any of the POST fields except `id` and `sortKey`, at least one | `ItemView` | member | 400, 404 gone |
| `/items/:itemId` | DELETE | none | `204` | member | 404 gone (client treats as done) |
| `/items/:itemId/move` | POST | `beforeId`: uuid or null, `afterId`: uuid or null | `ItemView` with the new `sortKey` | member | 400 timed item, 404 gone |
| `/days/:day` | PUT | `title?`, `note?` | `TripView` | member | 400 day outside trip dates |
| `/categories` | POST | `id`: uuid, `name` (req), `icon` (req, a `CATEGORY_ICONS` key) | `TripView` | member | 409 duplicate name or 30 reached |
| (existing) `/` | PATCH | adds `currency?` | `TripView` | member | 409 currency locked |

`ItemView` is the item document's group level fields with `_id` as `id`, plus `startTime` (`HH:mm` India time, or null) for the form. `TripView` gains `days`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Plan tab | list of days | `dayRange(trip.startDay, trip.endDay)` from `TripView` |
| Plan tab | "Day N" | position of the day in that range, 1 based |
| Plan tab | day title and note | `TripView.days[day]` |
| Plan tab | today, for the opening scroll | `todayIst(now)` (`shared/time.ts`, India time per spec 0001); used only when `TripView.stage` is `live` |
| Plan tab | order within a day | `compareTimeline` over `startAt` and `sortKey` (spec 0002) |
| Plan tab | "Day 2 of 3" on a spanning item | `daysBetween(item.startDay, day) + 1` of `daysBetween(item.startDay, item.endDay) + 1` |
| Item row | time | `formatTimeIst(item.startAt)` |
| Item row | category name and icon | `TripView.categories` by `item.categoryId`; missing id shows the fallback icon and no name |
| Item row | rough cost | `item.estimatedCost` with `TripView.currency` |
| Create | `startAt` | server: `istMoment(startDay, startTime)`, a new helper in `shared/time.ts`; null when `startTime` is null |
| Create | `sortKey` | input `sortKey` when given (Undo), else server: `sortKeyBetween(last key in the same startDay bucket, null)` |
| Create | `createdBy`, `updatedBy`, timestamps | session user and server clock |
| Patch | `startAt` when only the day changes | server: the stored India clock time of `startAt` on the new `startDay` |
| Patch | `sortKey` when the day changes | server: end of the new day's bucket |
| Patch | `endDay` when only the first day changes | server: the stored `endDay` moved by `daysBetween(old startDay, new startDay)` |
| Move | new `sortKey` | server: from the stored keys of `beforeId` and `afterId` (rule below), else the end of the bucket |
| Undo | every field of the deleted item | the `ItemView` held in the client cache when Delete was tapped |
| Maps tap | the URL | `place.mapsUrl`, else Google Maps search URL built from `place.name` and `place.address` |
| Currency lock | whether a cost exists | server: `items.countDocuments({ tripId, estimatedCost: { $ne: null } }) > 0` |
| Category add | the 30 limit, duplicate name | `trips.categories` length and names, checked in the same update filter |

Move key detail: the client sends the ids of the items that end up just before (`beforeId`, above it) and just after (`afterId`, below it) the dropped item, each null at an edge. The server loads both, checks both are untimed and in the same bucket as the moved item, and that `before.sortKey < after.sortKey`; then the new key is `sortKeyBetween(before?.sortKey ?? null, after?.sortKey ?? null)`. If any check fails, the key is `sortKeyBetween(last key in the bucket, null)`.

**Key invariants**:
- Every rule in spec 0002 for items holds after every write (`itemDoc` parse before insert or update, `spanInsideTrip` against the current trip dates).
- `startAt` is set only when `startDay` is set, and `istDayOf(startAt) === startDay`. Setting the day to null clears `startTime`, `startAt`, and `endDay`.
- Writes use `$set` per changed field and set `updatedAt` and `updatedBy` (spec 0002, last write wins per field).
- `categoryId` on write is null or an id in the trip's `categories`.
- A trip has at most 500 items and 30 categories; category names are unique per trip ignoring case and spaces at the ends.
- `currency` changes only while no item in the trip has an `estimatedCost`.
- `place.mapsUrl`, when set, is an `https` URL.
- `days[day]` exists only with a non empty title or note; an empty save removes the key with `$unset`.

**Security model**: all itinerary data is group level; any current member (owner or editor) may read and write every item, day detail, category, and the currency. Routes call `requireTripMember` before anything else and touch items only through `tripScope`, so an item id from another trip is never found (`404`). Former members and outsiders get `403`. No public read is added; public fields reach strangers only through `toPublicItinerary` (#19). Maps links open with `rel="noopener noreferrer"`. No regulated data.

**Configuration required**: none. Google Maps links need no key.

**Critical test scenarios**:
- Happy path: two members; A adds a timed lunch on day 2, an untimed check in, and a 3 day trek; B reloads and sees all three in the right order, the trek on days 2 to 4 with "Day 2 of 3" on day 3; B taps the lunch place and Google Maps opens the search. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-7**, **AC-11**
- Edit: changing a 09:30 item from day 2 to day 4 keeps 09:30 and the item moves; setting it to Not scheduled clears its time. Verifies **AC-4**
- Reorder: three untimed items, drag the last to the top by touch and by keyboard; reload shows the new order. Concurrent: A and B each move a different item into the same gap; both saves succeed and the order is stable. Verifies **AC-6**
- Delete and Undo: delete, Undo, the item is back with the same id and order; tapping Undo twice makes no duplicate. Verifies **AC-5**, **AC-16**
- Edit clash: A opens an item, B deletes it, A saves: the message shows, Save as new creates it. Verifies **AC-14**
- Limits and rules: 501st item gives 409; a `javascript:` maps link gives 400; a duplicate category name gives 409; changing currency after a cost exists gives 409. Verifies **AC-7**, **AC-9**, **AC-10**, **AC-12**
- Auth: a signed in non member calling every route gets 403; an item id from another trip in the path gets 404. Verifies **AC-13**

## Build plan

Skateboard: first a plan you can actually use end to end (see days, add, edit, delete, open a place), then drag to reorder, then the day details, categories and currency, then the clash handling and tests.

1. [x] Add the shared input schemas in `shared/schema/item-api.ts`: `createItemInput`, `patchItemInput`, `moveItemInput`, `dayDetailsInput`, `createCategoryInput`, the `ItemView` type, and the `https` rule on `mapsUrl`. Add `istMoment(day, 'HH:mm')` and `istClockOf(iso)` to `shared/time.ts`, and `mapsHref(place)` to `shared/place.ts`. Add `days` to `TripView` and `currency` to `patchTripInput`. Satisfies **AC-3**, **AC-7**, **AC-12**
2. [x] Write `server/items/items.ts` and `server/routes/items.ts`: list, create (idempotent by id, server `startAt` and `sortKey`, 500 limit), patch (day change keeps clock time and moves to the end of the new bucket), delete. Mount under `tripRoutes`. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-12**, **AC-13**, **AC-16**
3. [x] Build the Plan tab in `src/routes/_app/trips/$tripId/plan.tsx` with `src/lib/items.ts` (query `['items', tripId]`, `staleTime: 0`, mutations that invalidate it): day sections with sticky headers, day chips, opening on today when live, Not scheduled, `TimelineRow` rows with spanning days, skeleton, empty states, offline blocking. Satisfies **AC-1**, **AC-2**, **AC-11**, **AC-15**
4. [x] Build `ItemSheet` (on `ResponsiveSheet`, add and edit, field errors from the server) and the delete with the Undo toast, plus tapping a place to open `mapsHref`. Satisfies **AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-12**
5. [x] Add `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/utilities` (check the current versions when installing). Write the move route with the neighbour check and fallback, and the drag handle per day bucket (pointer, touch, keyboard sensors, announcements), optimistic with rollback. Satisfies **AC-6**, **AC-15**
6. [x] Add the day details sheet and `PUT /days/:day`; the inline "New category" in `ItemSheet` with `POST /categories` and the existing `IconPicker`; the currency picker in the trip details form and the lock check in `patchTrip`. Satisfies **AC-8**, **AC-9**, **AC-10**
7. [x] Handle the edit clash (404 on save shows Save as new or Discard; 404 on move or delete reloads quietly). Satisfies **AC-14**
8. [x] Add Vitest tests for `istMoment`, `mapsHref`, the move key fallback, idempotent create, the currency lock and the scoping 403 and 404, plus `scripts/check-items.ts` for a real database run like `check:trips`. Satisfies **AC-6**, **AC-7**, **AC-10**, **AC-13**, **AC-16**

## Consequences

**Positive**:
- The Plan tab becomes the working heart of the trip with no new collection or migration; spec 0002's shapes fit as they are.
- Order keys and start times are computed in one place (the server), so concurrent edits from companions cannot corrupt the order.
- Bookings (#8) can slot into the same day sections later through `compareTimeline`, which already ranks bookings after untimed items.

**Negative / tradeoffs**:
- Changes from companions show only when you return to the app or save; two people planning side by side will not see each other live.
- Moving an item to another day takes an edit, not a drag.
- Last write wins per field: if two people change the same item's title at once, one change is lost without warning.
- No end time yet, so Today (#10) treats a timed item as done once its start time passes.
- Free text places have no pins, so a vague name can open the wrong spot in Maps; a maps link fixes it per item.
- dnd-kit is a new dependency to keep updated.

**Neutral**:
- `TripView` grows by the `days` object (at most 60 entries).
- Spec 0005's trip details form gains a currency field.
- The plan reuses `TimelineRow`, `ResponsiveSheet`, `IconPicker`, `EmptyState`, `PublicMark` and the toasts from spec 0003.

## Follow-up

- [ ] Agent Skills and MCP servers for dnd-kit were deferred (your pick "Not now, later"). A dnd-kit skill would teach the builder its sensor and accessibility conventions; add one later if reordering gives trouble.
- [ ] End time for items (the schema has `endAt`) once Today view (#10) needs real durations.
- [ ] Renaming and deleting categories (spec 0002 already says deleting one clears `categoryId` on its items).
- [ ] Drag across days, if moving by editing turns out to be slow in practice.
- [ ] Record the itinerary conventions (server computed `sortKey` and `startAt`, items query key, `mapsHref`) in root `AGENTS.md` via `/audit` or `/sync`; the project has no `AGENTS.md` yet.
- [ ] Consider tightening the shared `place` primitive's `mapsUrl` to `https` for bookings and contacts too, when #8 and #9 are designed.
