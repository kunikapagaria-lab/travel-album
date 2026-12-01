# 0007. Bookings and tickets

**Date**: 2026-12-01
**Status**: Accepted

## Summary

The Tickets tab becomes the trip's wallet: every flight, train, bus, hotel, car rental and event ticket, entered by hand with its booking reference, seat, times and files, with the next one at the top as a big ticket card. You add one by picking its type, then filling in only that type's fields. Ticket PDFs and photos go straight from your phone to private file storage (Cloudflare R2) through short lived signed links, and open in your phone's own viewer. Each booking also shows in the Plan tab on its day as a read only row, hotels across every night of the stay. Times are India time for now, as everywhere else in the app.

## Rationale

Reasoning and the options compared: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a traveller at the airport, I want my next ticket and its PNR on top, one tap to copy, so that I'm not digging through email at the counter.
- As a trip planner, I want to enter each booking with the fields that matter for its type, so that the whole group has the details.
- As a traveller, I want the ticket PDF or the screenshot of the hotel voucher on my phone, so that I can show it when asked.
- As a group member, I want to see only my own bookings when we travel separately, so that I don't board the wrong bus.
- As a planner, I want bookings to appear in the day plan at their time, so that the itinerary shows the whole day.

**Acceptance criteria**:
- **AC-1**: The Tickets tab lists the trip's bookings in time order (by `startAt`, else `startDay`; ties by `_id`). The earliest booking that is not past (`isBookingPast`, spec 0002) shows first under "Next up" as a full `TicketCard`; the other upcoming ones follow under "Later" as compact rows; past ones sit under "Past · N", collapsed until tapped. Bookings whose `startDay` is outside the trip dates appear in their own "Outside trip dates" group after "Later". Tapping any booking opens its details.
- **AC-2**: An "Only mine" chip filters the list to bookings where you are in `travellerIds`. The choice is remembered on this device per signed in person and survives a reload; "Next up" follows the filter.
- **AC-3**: "Add booking" opens a sheet with a grid of the 7 types. Picking one shows a form with the common fields (title, provider, booking reference, start day and time, end day and time, from, to, seat, price in the trip's currency, notes, travellers) and only that type's detail fields from spec 0002, with type specific labels: hotel "Hotel", "Check in", "Check out"; car rental "Pickup", "Drop off"; flight, train and bus "From", "To", "Departs", "Arrives"; event "Venue" (the `details.venue` field) and no From and To. Time fields say "India time".
- **AC-4**: Title is required, up to 120 characters; left empty with both From and To named, it fills in as "{From} to {To}" before saving. The start day is required and may fall outside the trip dates. An end day must be after the start day; an end time needs a start time and must not be before it. Short fields are capped at 60 characters, notes at 5,000; the price is canonical money; hotel guests are a whole number from 1 to 20. Errors show next to the field. The server checks the same rules and refuses a 201st booking with `409 conflict`.
- **AC-5**: Travellers is a checklist of current members, all ticked for a new booking; at least one must stay ticked. The server keeps only current members (`sanitizeTravellerIds`, spec 0002).
- **AC-6**: The booking details sheet shows every filled field with its label, the reference in large type with a copy button (spec 0003's `TicketCard` behaviour), the travellers' names, and the files. It has Edit and Delete. Editing reuses the form, prefilled, and sends only changed fields; the type cannot be changed (delete and add again).
- **AC-7**: In the form and on the details sheet you can attach files: PDF, JPEG, PNG, WebP or HEIC, each up to 10 MB, many per booking. A wrong type or a too large file is refused before upload with a message naming the file. On a phone the picker offers the camera too.
- **AC-8**: Saving a booking saves the booking first, then uploads each picked file one by one with its own progress; the sheet stays open until all are done. A file that fails shows "Couldn't upload" with Retry and Remove on the booking's details, and the booking itself is kept. A 101st file in the trip is refused with `409 conflict`.
- **AC-9**: Tapping a file opens it in a new tab through a link valid for 5 minutes; the phone's own viewer shows it. Each file has a Delete with a confirm; it disappears from the booking, and its stored file is removed.
- **AC-10**: Deleting a booking asks "Delete {title} and its N files?" (or without files, "Delete {title}?"). Confirming removes the booking and its file records at once, then the stored files best effort. The trip owner deleting the whole trip also removes every stored file under the trip (`trips/{tripId}/`), best effort and safe to repeat.
- **AC-11**: The Plan tab shows each booking whose dates touch the trip as a read only row with its type icon in that day's timeline, ordered by `compareTimeline` (spec 0002). A hotel shows "Check in" on its first day (at its time if set), "Staying at {hotel}" on each day in between, and "Check out" on its last day; a car rental shows "Pickup", then "Car rental" on days between, then "Drop off"; other multi day bookings show "Day n/m" like items. Tapping the row opens the booking details sheet. Bookings outside the trip dates are not in Plan.
- **AC-12**: Price shows as "{currency} {amount}" in the trip currency. A booking price counts towards the currency lock from spec 0006: once any item cost or booking price exists, changing the currency is refused.
- **AC-13**: Every current member can add, edit and delete any booking and file. A non member gets `403`, a missing trip `404`; a booking or file id that does not belong to the trip in the path gets `404`. Download and upload links are issued only after this check, and the bucket is private.
- **AC-14**: Saving edits to a booking a companion deleted shows "Someone deleted this booking" with "Save as new" (creates a booking from the form, without the old files) and "Discard". Creating with an id that already exists in the trip returns that booking with `200` and changes nothing; an id from another trip gets `409`.
- **AC-15**: Loading shows skeletons; a trip with no bookings shows an empty state with "Add your first booking"; offline, saves, uploads and deletes are blocked with "You're offline. Connect to save.". When R2 is not configured, booking routes still work and file routes answer with "File storage isn't set up yet" (`500`), shown as a toast.

## Decision

**Chosen option**: Option 1: Bookings with per type forms, files uploaded straight to R2 after the booking saves, signed with the AWS SDK v3.

Store bookings and file records in MongoDB as spec 0002 shaped them, put files in a private R2 bucket reached only through 5 minute signed links the API issues after the membership check, and show bookings in Tickets (time ordered, next up first) and as read only rows in Plan.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`)

**Decisions made in this spec** (pick, why, runner up):
- **A storage module behind an interface.** `server/storage/r2.ts` exports `createUploadUrl`, `createDownloadUrl`, `headObject`, `deleteObjects(keys)` and `deletePrefix(prefix)`; routes get it through `server/storage/index.ts`, which a check script can swap for an in memory fake. Why: route checks and tests run without a real bucket, and R2 setup stays out of every other feature's way. Runner up: call the SDK in routes directly, simpler but untestable without R2.
- **Lazy R2 configuration.** The four `R2_` variables are read and validated the first time a file route runs, not at startup. Why: everything else keeps working on a machine without R2 (your local setup today), and a missing variable fails loudly with "File storage isn't set up yet" only where it matters. Runner up: require them at startup, which would break the whole API until R2 exists.
- **Bookings list carries its files.** `GET /bookings` returns each booking with its `attachments[]` in one response. Why: the Tickets tab needs both at once; at most 200 bookings and 100 files per trip. Runner up: a separate files call per booking.
- **Times as `HH:mm`, composed on the server.** Same as items (spec 0006): inputs send `startTime` and `endTime`; the server builds `startAt` and `endAt` with `istMoment` on `startDay` and `endDay ?? startDay`. Changing only a day keeps its clock time. Why: one rule for times in the whole app. Runner up: the client sends ISO moments.
- **Upload record written only on confirm.** The upload link call creates no record; `POST .../confirm` checks the object with a HEAD request (exists, size within the cap and equal to the declared size, content type as declared) and only then inserts the record. Confirm is idempotent by attachment id. Why: no half made records; a dropped upload leaves only an orphan file under the trip prefix, removed with the trip. Runner up: insert a "pending" record first, which needs a state field and cleanup.
- **The 100 file limit is checked twice**: when the link is asked for, and again on confirm. Why: two people uploading at once can only overshoot by a file or two, and confirm refuses the extra. Runner up: reserve slots, which needs pending records.
- **Title from route.** An empty title with both From and To filled becomes "{From} to {To}" in the form before saving. Why: most transport bookings are named that way, and typing it twice is friction. Runner up: always require a typed title.
- **Download names.** The signed GET sets `Content-Disposition: inline; filename="<fileName>"` (quotes and non ASCII safely encoded) so the viewer shows the file and a save keeps its name. Why: inline opens the phone's viewer instead of forcing a download. Runner up: `attachment`, which always downloads.

## Feature design

**Data model sketch** (no new collections, no migration; shapes from spec 0002):

| Record | Key | Relationship | Fields this feature reads and writes |
|---|---|---|---|
| `bookings` | `_id` uuidv7 made by the client | N:1 `tripId` → `trips._id` (max 200) | `type` (fixed after create), `title`, `provider`, `reference`, `startDay` (may be outside the trip), `endDay`, `startAt`, `endAt`, `from`, `to` (place, `name` required when set, address and https maps link optional), `seat`, `price`, `notes`, `travellerIds` (≥1, current members), `details` per type, authorship |
| `attachments` | `_id` uuidv7 made by the client | N:1 `parent.id` → `bookings._id` (`parent.kind = 'booking'`); N:1 `tripId` (max 100 per trip) | `r2Key = trips/{tripId}/{_id}`, `fileName`, `contentType`, `size`, `createdAt`, `createdBy` |
| `trips` | | | read: `currency`, `members`, dates; the currency lock also counts `bookings.price` |

Indexes from spec 0002 serve every read: `bookings { tripId: 1, startDay: 1 }`, `attachments { tripId: 1, 'parent.kind': 1, 'parent.id': 1 }`.

**State transitions**: a file is `picked` (on the device) → `uploading` → `uploaded` (record exists), or `failed` (Retry goes back to `uploading`, Remove drops it). Only `uploaded` exists on the server. Bookings have no states beyond past or not past, computed from time (spec 0002).

**API surface** (all under `/api/trips/:id`, Hono routes in `server/routes/bookings.ts` mounted from `tripRoutes` like `planRoutes`; every route signed in and calls `requireTripMember` first, then reads and writes only through `tripScope`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/bookings` | GET | none | `BookingView[]`, each with `attachments: AttachmentView[]` | member | 403, 404 |
| `/bookings` | POST | `id` uuid (req), `type` (req), `title` (req), `startDay` (req), `endDay?`, `startTime?` `HH:mm`, `endTime?`, `provider?`, `reference?`, `from?`, `to?`, `seat?`, `price?`, `notes?`, `travellerIds?`, `details?` | `BookingView`, `201` new or `200` already here | member | 400, 409 limit, 409 id in another trip |
| `/bookings/:bookingId` | PATCH | any POST field except `id` and `type`, at least one | `BookingView` | member | 400, 404 gone |
| `/bookings/:bookingId` | DELETE | none | `204` | member | 404 gone |
| `/bookings/:bookingId/attachments/upload` | POST | `id` uuid, `fileName` ≤200, `contentType` (allowlist), `size` 1..10 MB | `{ url, headers: { 'content-type' } }`, a signed PUT valid 5 minutes for `trips/{tripId}/{id}` | member | 400 type or size, 404 booking gone, 409 limit, 500 storage not set up |
| `/bookings/:bookingId/attachments/:attachmentId/confirm` | POST | `fileName`, `contentType`, `size` (same as asked) | `AttachmentView`; `200` if already confirmed | member | 400 object missing or size or type mismatch, 404 booking gone, 409 limit |
| `/attachments/:attachmentId/url` | GET | none | `{ url }`, a signed GET valid 5 minutes, inline with the file name | member | 404 |
| `/attachments/:attachmentId` | DELETE | none | `204` | member | 404 |
| (existing) `DELETE /` (trip) | | | now also clears `trips/{tripId}/` in R2 after the records go | owner | |

`BookingView` is the booking with `_id` as `id`, plus `startTime` and `endTime` (`HH:mm` India time or null) and `attachments`. `AttachmentView` is `{ id, bookingId, fileName, contentType, size, createdAt, createdBy }` (no `r2Key`).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Tickets | order | `startAt`, else `startDay` at noon India time for comparison; ties by `_id` |
| Tickets | "Next up" | first booking in that order where `isBookingPast(b, now)` is false (spec 0002), after the "Only mine" filter |
| Tickets | past or not | `isBookingPast` with the device clock |
| Tickets | "Outside trip dates" | `startDay` outside `[trip.startDay, trip.endDay]` (`TripView`) |
| Tickets | "Only mine" state | `localStorage['tickets-only-mine:{userId}']`, read safely; missing means off |
| Tickets | your user id | the session user in the route context (spec 0004) |
| Tickets, details | traveller names | `TripView.members` by `travellerIds`; an id no longer in the trip is not shown |
| Details | price text | `booking.price` with `TripView.currency` (`formatCost`, spec 0006) |
| Details | type labels and fields | a per type field config in `src/lib/bookings.ts` (labels from AC-3, fields from spec 0002) |
| Create, patch | `startAt`, `endAt` | server: `istMoment(startDay, startTime)`, `istMoment(endDay ?? startDay, endTime)` |
| Create, patch | `endAt` when only a day changes | server: the stored India clock time of `endAt` on the new end day |
| Create | `travellerIds` default | input, else every current member; always through `sanitizeTravellerIds` |
| Create | title when empty | client: "{from.name} to {to.name}" when both are set |
| Create | authorship | session user, server clock |
| Upload link | object key | `attachmentKey(tripId, attachmentId)` (spec 0002) |
| Upload link | expiry | 5 minutes (spec 0001) |
| Confirm | stored size and type | the HEAD response, which must equal the declared values |
| Download | file name shown | `attachments.fileName` in `Content-Disposition` |
| Plan row | label per day | AC-11 rules from `type`, `startDay`, `endDay`, `startAt` |
| Plan row | hotel name | `from.name` (spec 0002: the hotel is `from`), else the title |
| Currency lock | any money | `items.estimatedCost ≠ null` or `bookings.price ≠ null` in the trip |
| Trip delete | files to remove | every object under `tripPrefix(tripId)`, listed from R2 |

**Key invariants**:
- Every booking satisfies spec 0002's `bookingDoc` after every write; `type` never changes after create.
- `travellerIds` holds only current members and is never empty.
- An attachment record exists only when its R2 object exists with the recorded size and type; its key is always `trips/{tripId}/{id}`; its parent booking is in the same trip.
- At most 200 bookings and 100 attachment records per trip.
- Deleting a booking deletes its attachment records in the same request; R2 objects follow best effort, and an orphan object is harmless (never listed, removed with its trip).
- Signed links are issued only after `requireTripMember`, last 5 minutes, and name exactly one key; the bucket allows no public reads.
- Writes `$set` changed fields only and stamp `updatedAt`, `updatedBy`.

**Security model**: all booking and file data is group level and never public (spec 0002); the shared itinerary (#19) shows only `type`, days, times and place names. Any current member may read and write every booking and file. Routes check membership first and reach records only through `tripScope`, so ids from another trip return `404`. Signed URLs carry no session and expire after 5 minutes; a leaked link exposes one file for at most that long. The upload link signs the key and content type, so it cannot write elsewhere; confirm checks the real size and type. R2 credentials live only in server environment variables; the API token is scoped to the one bucket with object read and write. File names are shown as text, never as HTML.

**Configuration required**:
- `R2_ACCOUNT_ID`: the Cloudflare account id, for the endpoint `https://{id}.r2.cloudflarestorage.com`.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: an R2 API token with Object Read and Write on this bucket only.
- `R2_BUCKET`: the bucket name.
- One time setup (you, before the file milestone): create the bucket (private); create the token; add a CORS rule allowing `PUT` and `GET` from `http://localhost:5173` and the production origin, with allowed header `content-type`, max age 3600; put the four variables in `.env` and in Vercel. `/develop` stops before the file milestone and asks if they are missing; everything before it works without R2.

**Critical test scenarios**:
- Happy path: add a flight with PNR, seat and terminals for two travellers, a hotel over three nights and a train outside the trip dates; Tickets shows the flight under Next up, the hotel under Later, the train under Outside trip dates; Plan shows the flight at its time, the hotel as Check in, Staying at, Check out. Verifies **AC-1**, **AC-3**, **AC-11**
- Files: attach a PDF and a 12 MB photo: the photo is refused before upload; the PDF uploads, confirms, opens through a signed link; delete it and the object is gone. Verifies **AC-7**, **AC-8**, **AC-9**
- Failure: the upload PUT fails; the booking stays, the file shows Retry; Retry succeeds. Confirm without an object gives 400; confirm twice gives the same record. Verifies **AC-8**
- Delete: delete a booking with two files: records gone at once, objects removed; delete the trip: no objects left under its prefix. Verifies **AC-10**
- Limits and rules: 201st booking 409; 101st file 409; end time before start 400; changing currency after a booking price exists 409. Verifies **AC-4**, **AC-8**, **AC-12**
- Auth: a non member gets 403 on every route, including upload and download links; a booking or file id from another trip gives 404. Verifies **AC-13**
- Clash: A edits, B deletes, A saves: Save as new works without the files. Verifies **AC-14**

## Build plan

Skateboard: first the bookings themselves end to end (add, list, details, Plan rows) with no file storage, so the tab is useful even before R2 exists; then files; then the remaining edges and checks.

1. [x] Add the shared booking input schemas in `shared/schema/booking-api.ts` (`createBookingInput` as a discriminated union by type with each type's `details`, `patchBookingInput`, `uploadRequestInput`, `confirmUploadInput`, `BookingView`, `AttachmentView`), reusing `clockTime`, `placeInput` and `moneyInput` from spec 0006. Satisfies **AC-3**, **AC-4**, **AC-5**
2. [x] Write `server/domain/bookings.ts` (pure: new booking doc, patch merge keeping clock times, title and traveller rules, view mapping) and `server/bookings/bookings.ts` (list with attachments, idempotent create, patch, delete with attachment records, 200 limit), plus `server/routes/bookings.ts` mounted under `tripRoutes`. Extend `tripHasCosts` to count booking prices. Satisfies **AC-4**, **AC-5**, **AC-6**, **AC-10**, **AC-12**, **AC-13**, **AC-14**
3. [x] Build the Tickets tab (`src/routes/_app/trips/$tripId/tickets.tsx`, `src/lib/bookings.ts` with the query `['bookings', tripId]` never stale and the per type field config): Next up card, Later, Outside trip dates, Past, Only mine chip, empty and loading states, the type picker and `BookingSheet` form, the details sheet with copy, edit and delete confirm, the edit clash. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-10**, **AC-14**, **AC-15**
4. [x] Show bookings in Plan: extend `layoutPlan` with bookings and the AC-11 day labels, render them as read only rows in `PlanSection` that open the booking details sheet, and load `['bookings', tripId]` on the Plan route. Satisfies **AC-11**
5. [x] Stop if the `R2_` variables are missing and ask for the one time setup. Add `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (check the current versions when installing); write `server/storage/` (interface, R2 implementation with lazy config, an in memory fake) and the upload link, confirm, download link and file delete routes, with the 100 file limit. Make trip delete call `deletePrefix`. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-10**, **AC-13**, **AC-15**
6. [x] Add files to the app: the file picker with type and size checks, upload after save with per file progress, Retry and Remove, open by signed link, delete with confirm, the "storage not set up" toast. Satisfies **AC-7**, **AC-8**, **AC-9**, **AC-15**
7. [x] Add Vitest tests (booking schemas per type, patch time rules, title from route, list order and Next up, Plan labels for hotel and car, Content-Disposition encoding) and `scripts/check-bookings.ts` (`pnpm check:bookings`) running the routes against a throwaway database with the fake storage, covering limits, idempotency, confirm checks, scoping and cascade. Satisfies **AC-1**, **AC-4**, **AC-8**, **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-14**

## Consequences

**Positive**:
- The tab is useful before R2 exists: bookings, Plan rows and the next ticket work without file storage.
- Files never pass through the Vercel function, so its size and time limits never bite, and storage stays inside R2's free allowance.
- Today view (#10) gets everything it needs: travellers for "your next ticket", the times, and the reference.

**Negative / tradeoffs**:
- Times abroad must be entered as India time; an arrival in Dubai is shown in India time. This is wrong for international trips until local time zones are added.
- HEIC photos (iPhone's default) open only in Safari; on Android Chrome or desktop Chrome they download instead of showing. Choosing "Most compatible" in the iPhone camera settings, or sharing a screenshot, avoids it.
- A file is not viewable offline; that waits for #11.
- No Undo for deleting a booking; the confirm is the only guard.
- Two uploads at the same moment can overshoot the file limit check at link time; confirm catches it, and the extra upload is left as an orphan object until the trip is deleted.
- The AWS SDK adds weight to the API bundle (only the API loads it).

**Neutral**:
- New environment variables and a one time bucket setup.
- `tripHasCosts` now reads two collections.
- Plan now loads two queries (items and bookings).

## Follow-up

- [ ] One time R2 setup (bucket, token, CORS, the four variables in `.env` and Vercel) before build step 5.
- [ ] Agent Skills and MCP servers for the AWS SDK and Cloudflare R2 were deferred (your pick "Not now, later"). A Cloudflare MCP server could later check the bucket and CORS rule for you.
- [ ] Local time zones per booking for international trips (changes specs 0001 and 0002).
- [ ] Trip level documents (visa, insurance) without a booking; the data shape already allows `parent.kind = 'trip'`.
- [ ] Converting HEIC to JPEG on upload, if Android companions can't open iPhone photos.
- [ ] Record the storage conventions (signed links only, the storage interface, lazy R2 config) in root `AGENTS.md` via `/audit` or `/sync`.
