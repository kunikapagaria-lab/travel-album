# 0016. Trip album on your device

**Date**: 2026-12-02
**Status**: Accepted

## Summary

> Update 2026-12-20: spec [0022](0022-album-photo-sync/index.md) supersedes the "never uploaded" rule (AC-22): the phone copy stays first, and photos, edits, deletes and the album cover now back up to your own account and show on every device you sign in on. They stay private to you. Where this spec says "only on the device" or "never sent", read it as "saved on the device first".

Each trip gets an Album tab where you add photos from your phone's gallery. They are shrunk and saved on your device first, in the browser's own storage, then backed up to your own account (spec 0022). Photos group by trip day (read from the date inside each photo), can be linked to an itinerary item or booking, and carry a caption, a favorite heart, and a hand set order. You pick one photo as the album cover, and it also becomes your own trip cover. Companions never see any of it, and the whole feature works with no signal. Before spec 0022 a lost phone or cleared browser data lost the album; now the cloud copy and the backup export (#17) cover that, and the album still shows how much space it uses and whether the browser has promised to keep it.

## Context

> ⚠️ Premise note: The scope calls this "your album, safe on your device", but a browser can clear its own storage. Spec 0001 records that iPhone Safari may wipe stored data after 7 days of not using the app unless it is installed, and that losing the phone loses the photos. `navigator.storage.persist()` is a request the browser may refuse, so "stay on your device after closing the app" is reliable, but "never lost" is not. The honest framing is: this feature stores photos safely day to day and tells you when they are not protected, while the real safety net is the export (#17). Until #17 is built the album has no way out, so build #17 soon after this. You chose not to add an install warning here; the storage line (AC-13) is the only warning, so it must say plainly when storage is unprotected.

Spec 0001 settled the storage choice: Dexie (a friendly layer over the browser's IndexedDB database) with `navigator.storage.persist()`. Spec 0002 sketched two device tables, `photos` and `albums`. Spec 0008 already built the device database `trip-album-device` (file `src/lib/device-store.ts`, version 2 today), a photo shrinking routine (`resizePhoto` in `src/lib/device-db.ts`: longest side 2560 px, JPEG 0.85), the once only persist request, and the "your own trip cover" slot (`deviceCovers`). Spec 0011 added the saved data cache, the offline queue and the remembered person who can use the app offline.

Two details differ from the earlier sketch: spec 0002 names the database `trip-album`, but the real one is `trip-album-device`; and the sketch keeps the full photo and its preview in one row, which this spec splits (Decision).

The trip bar already has six items (Today, Plan, Tickets, Packing, To do, More). This feature adds a seventh, which is a real fit problem on a 360px phone.

This is a mobile first PWA built by one person at the Prototype workflow level, so reusing what exists (the shrink routine, the device database, `@dnd-kit` for dragging, `vaul` sheets) beats adding libraries.

## Requirements

**User stories**:
- As a traveller, I want to add photos from my gallery to my trip, so the trip becomes a keepsake.
- As a traveller, I want my photos filed under the right day without sorting 50 by hand.
- As a traveller, I want to caption, favorite, move and reorder photos, and attach them to a place or booking.
- As a private person, I want to know my photos are visible only to me and no companion can see them.
- As a traveller with no signal, I want the album to work on a plane.
- As a careful person, I want to see when my photos are at risk of being cleared.

**Acceptance criteria**:

*Where it lives*
- **AC-1**: The trip bar gets a seventh item, "Album", between To do and More, opening `/trips/$tripId/album`. It shows in every trip stage. It must fit a 360px wide phone with no clipped or overlapping items (only the active item shows its label, as today). If it cannot fit, the Album pill is dropped and a prominent "Album" card on the More page opens the same route (the route and everything below stay the same).
- **AC-2**: The page header shows the trip name, "N photos", a "Favorites" chip (off by default, not remembered), an "Add photos" button, a "Select" button, and the storage line (AC-13).
- **AC-3**: Below the header the album is a vertical list of sections. First, "Not on a trip day" when it has any photos (AC-9). Then one section per trip day in date order, headed "Day 3, Wed 12 Mar" with its photo count and a small "+" button (AC-7). A day with no photos shows as one slim row "No photos yet" with the "+" button. With the Favorites chip on, only photos that are favorites show, and days with none are hidden.
- **AC-4**: Inside a section photos show as a grid of square thumbnails (3 across on a phone, more on wider screens) in `sortKey` order (AC-17). A favorite shows a small heart on its thumbnail. A photo with a caption shows a small caption mark.
- **AC-5**: An empty album (no photos at all) shows an empty state with "Add photos" and the line "Your photos stay on this device. Your companions never see them." Loading shows grey squares. A storage failure shows AC-14's message.

*The viewer*
- **AC-6**: Tapping a thumbnail opens a full screen viewer on the address `?photo=<id>` of the album page, so Back closes it. You move between photos by swiping or the arrow keys, through the photos in the order and filter currently shown. You can pinch to zoom (the browser's own zoom), and close with the close button, Escape, or by swiping down. The viewer shows the caption, the day, and the item or booking name when linked. Its actions are: favorite, edit caption, move to another day, attach or detach an item or booking, "Use as album cover", Share (AC-19), and Delete (AC-18). Only the open photo and the ones next to it load their full image.

*Adding photos*
- **AC-7**: "Add photos" opens the phone's own picker for images, with many allowed. There is no separate camera button; phones usually offer the camera inside the picker. Photos can be added from four places: the Album page "Add photos" (no day chosen), a day's "+" (files them under that day), the Today screen on live trip days (a button "Add photos" filing them under today), and the Photos row in an item's or booking's details (AC-21).
- **AC-8**: One pick may hold at most 100 photos. A pick over 100 adds nothing and says "Pick up to 100 photos at a time". A single file over 50 MB is skipped as "too large" (AC-10).
- **AC-9**: Each photo's day is set in this order. (1) If you added from a day's "+", from Today, or from an item or booking, that day (the item's or booking's first day) wins. (2) Otherwise the date taken inside the photo (its `DateTimeOriginal`, else `CreateDate`, read as written, with no time zone shift). (3) Otherwise the file's modified date in the phone's local time. (4) Otherwise no day. A photo whose day falls outside the trip dates keeps that real date and shows under "Not on a trip day", as does a photo with no day. You can move any photo to any trip day or back to "Not on a trip day" (AC-16).
- **AC-10**: Each photo is checked, shrunk and saved on the phone: a full image with the longest side at most 2560 px as JPEG 0.85 (HEIC and other formats become JPEG), plus a thumbnail with the longest side 480 px as JPEG 0.8. Two photos are worked on at a time. A progress bar says "Adding 12 of 40" with a "Stop" button. Each photo is saved whole, in one step, as it finishes, so stopping, leaving the page or closing the app keeps the finished ones and leaves nothing half saved. A file that is not an image, is corrupt, is too large, or that this browser cannot open is skipped.
- **AC-11**: When the batch ends, a summary stays on screen until dismissed: "Added 38, skipped 2 duplicates, 2 couldn't be read", with the names of the skipped files under a "Show" toggle. With nothing skipped it is a short toast "Added 38 photos".
- **AC-12**: A photo counts as a duplicate when the same trip already has one from you with the same original file name, file size and file modified time. Duplicates are skipped and counted, never saved twice.

*Storage safety*
- **AC-13**: The page footer shows a storage line: "124 photos on this device, 86 MB of about 4 GB used" and either "Storage is protected" or "Not protected: your browser may clear it". "Protected" means `navigator.storage.persisted()` is true. The browser is asked to keep storage permanently (`persist()`) the first time any photo is saved. Where the browser cannot report the numbers, the line shows only the photo count.
- **AC-14**: When the browser says storage is full, the batch stops, the photos already saved stay, and the message says "Storage is full. Added 12, 28 not added." When this browser cannot keep data at all (private window, storage turned off), "Add photos" is disabled and a notice says "This browser can't keep photos on this device".

*Organising photos*
- **AC-15**: Each photo has a caption (trimmed, up to 500 characters, may be empty) and a favorite heart. Tapping the heart in the viewer or the thumbnail menu toggles it.
- **AC-16**: "Move to another day" lists every trip day plus "Not on a trip day". A moved photo goes to the end of the new day. "Attach to" lists the items and bookings whose days include the photo's day (a spanning item appears on every day it covers); a photo is attached to at most one item or booking. Moving a photo to a day the item or booking does not cover detaches it. Detaching leaves the photo on its day.
- **AC-17**: Photos in a section are ordered by `sortKey` (AC-22), which starts as the time taken (so a day reads in the order shot). A "Reorder" button on a day section lets you drag photos by their thumbnails (touch and mouse, also by keyboard), and only the dragged photo changes. Reorder is off while the Favorites chip is on or in Select mode.
- **AC-18**: Deleting a photo, in the viewer or by selection, always asks first: "Delete this photo? It is only on this device and can't be brought back." (with the count for many). Deleting removes its details and its full image together. If the photo is the album cover, the cover is cleared too (AC-20).
- **AC-19**: "Share" in the viewer opens the phone's share sheet with the full JPEG when the browser can share files. Where it cannot (most desktop browsers), the button reads "Save a copy" and downloads the JPEG. The photo leaves the device only when you choose this, one photo at a time.
- **AC-20**: "Use as album cover" sets `albums.coverPhotoId` and copies the full image into your own trip cover for this trip (`deviceCovers`, spec 0008), so the trip card and home screen use it. "Remove album cover" clears both. A cover set through "Use my own photo" in Trip details (spec 0008) is the same slot and replaces or is replaced by the album cover. With no album cover set, the album page header and the "Albums from past trips" card show the first favorite, else the first photo; the trip's own cover is not changed by this default.
- **AC-21**: Select mode (the "Select" button, or pressing and holding a thumbnail) shows checkmarks and a bar with "Favorite", "Move to day" and "Delete" for all chosen photos, plus "Select all in this day". Each bulk action changes only the chosen photos. Item and booking details get a "Photos" row showing up to 4 thumbnails of attached photos with "See all N" (opens the viewer) and "Add photos", which attaches and files them under that item's or booking's first day. A booking or item with no day files the photos under "Not on a trip day".

*Privacy, accounts, trip changes*
- **AC-22**: Photos are private to you. Replaced by spec 0022 (AC-16, AC-17): your own account holds a cloud copy, and no trip view, sync payload of trip data, log, invite preview or shared itinerary ever carries a photo, a caption, a thumbnail or a count. Companions cannot tell whether you have an album. The album code itself still imports no API client (`album.ts` only writes the phone database and queues changes).
- **AC-23**: Every photo and album row is keyed by account, so a second account on the same phone never sees another's photos. Signed in, or offline with the remembered person (spec 0004 and 0011), you can open your album; fully signed out, you cannot, and signing out keeps the photos. The account menu has "Photos on this device", opening `/albums` (AC-24).
- **AC-24**: `/albums` lists your albums, each as a card with the cover (AC-20), the saved trip name and dates, and the photo count; albums for trips that still exist open the trip's Album tab. The menu on that page has "Remove all my photos from this device", which asks first and clears every photo, preview, album and album cover for this account.
- **AC-25**: The `albums` row (trip name and days) is made when the first photo is added and refreshed every time the trip loads successfully. When the server answers 403 or 404 for a trip that has an album (deleted, you left or you were removed), the album shows a notice "This trip is gone" with "Delete album" (asks first) and "Keep for now". Export joins these actions when #17 ships. The app never deletes photos on its own. Deleting an itinerary item leaves its photos on their day, unattached.
- **AC-26**: When a trip's dates change, photos keep their stored day. Those now outside the dates show under "Not on a trip day" and can be moved.

*Offline, speed, access*
- **AC-27**: Everything here works with no signal and with no sync, since nothing touches the server. Trip name, days, and item and booking names come from the saved trip data (spec 0011), or from the `albums` row when the trip is gone.
- **AC-28**: A day with 200 photos scrolls smoothly: only the thumbnail rows near the screen hold temporary image links, and links are released when they scroll away or the page closes. The grid never reads full images.
- **AC-29**: Thumbnails and controls have touch targets of at least 44px and work by keyboard. Each thumbnail is a button labelled like "Photo 3 of 12 on Day 2, favorite, caption: Sunset". The viewer's image has alt text from the caption, else "Photo from Day 2". A favorite is shown by a heart shape, never by colour alone. The viewer respects reduced motion.

## Options considered

### Option 1: An Album tab with day sections, a swipe viewer and a two table device store (chosen)

A trip Album tab over Dexie: `photos` (details and a small preview) and `photoFiles` (the full image), plus `albums`. Photo dates come from the file via exifr; the viewer is CSS scroll snap.

**Pros**:
- Matches the stack decided in spec 0001 and the device database already running.
- Small data per grid row keeps long days fast on a phone.
- A seventh bar item makes the album easy to find during and after the trip.

**Cons**:
- Seven items strain the trip bar at 360px (AC-1).
- Two tables mean every add and delete is a two table write that must be one step.
- A new dependency (exifr) and a new Dexie version.

### Option 2: One table with both images in each row

**Pros**:
- Simpler writes, one delete.

**Cons**:
- Listing a day can pull large images into memory, which risks slow screens and crashes on older phones.

### Option 3: Photos inside Plan and Today only, with no album screen

**Pros**:
- No new tab; the least new UI.

**Cons**:
- No place to browse everything or see favorites, and "album" is the point of the last release.

## Decision

**Chosen option**: Option 1: An Album tab with day sections, a swipe viewer and a two table device store.

Add Dexie version 3 to `trip-album-device` with `photos`, `photoFiles` and `albums`, a device only module for adding, organising and removing photos, an Album page and viewer, a `/albums` page for all your albums, and entry points on Today and the item and booking details. No server code is written.

### Decisions made in this spec (pick, why, runner up)

- **Two tables for the photo.** `photos` holds details and the 480 px thumbnail, `photoFiles` holds the full image. Why: the grid and counts never touch big blobs. Runner up: one table.
- **Reuse the cover shrink routine** (2560 px, JPEG 0.85) and add a thumbnail step. Why: same rule as spec 0008, and HEIC becomes JPEG so every browser can show it. Runner up: keep originals (3 to 10 MB each fills storage fast).
- **Read dates with exifr** (the small build), fed the original file before shrinking, only for `DateTimeOriginal` and `CreateDate`. Orientation is already handled when the photo is decoded (`imageOrientation: 'from-image'` in the existing routine). Why: on iPhone the file's modified time is often the day of adding, not shooting. Runner up: modified time only. A choice you made; no Agent Skill or MCP server search was run (you declined).
- **The date is read as written, with no time zone.** `takenAt` is stored as `YYYY-MM-DDTHH:mm:ss` and `day` is its date part. Why: trip days are calendar dates, and the camera clock already shows the local time at the place. Runner up: convert to Asia/Kolkata, which would put evening photos from abroad on the wrong day.
- **Explicit context beats the photo's date.** Adding from a day, Today or an item files under that day even if the date says otherwise. Why: it is a deliberate act, and one pick can then be sorted in one go. Runner up: always the photo's date.
- **One ordering field.** `sortKey` is a number: the time taken as milliseconds when known, else the time added plus the photo's place in the batch. Dragging sets the dragged photo's key halfway between its new neighbours; if the gap runs below 1, that day is renumbered in steps of 1000. A moved photo gets the day's highest key plus 1000. Why: one rule serves default order and hand order, and only one row changes per drag. Runner up: a separate manual order field.
- **A photo links to one item or one booking** (`itemId` or `bookingId`, never both). This adds `bookingId` to the model you confirmed, because you chose both item and booking details as entry points. Why: bookings are not items. Runner up: items only.
- **Duplicate rule is file name plus size plus modified time**, found through an index on `[userId+tripId+fileName+fileSize]` and then compared on `fileModified`. Why: cheap, no hashing. Runner up: hashing, which is slower on big picks.
- **Batch limits.** Up to 100 photos per pick and 50 MB per source file. Why: keeps a phone from freezing. The real limit is the browser's storage, shown in the storage line.
- **Two photos processed at a time, on the main thread** using `createImageBitmap` and `OffscreenCanvas` as the cover routine does. Why: no worker to build; the work is async. Runner up: a Web Worker, only if a real phone stutters.
- **Thumbnails** show as temporary image links (`URL.createObjectURL`) made when a row nears the screen (an IntersectionObserver with a 600px margin) and released when it leaves. Why: no virtual list library, which fights day sections and dragging. Runner up: TanStack Virtual.
- **Viewer** is built with CSS scroll snap and the browser's own pinch zoom, no library; full images load for the current photo and its two neighbours. Runner up: Embla carousel.
- **Reorder** uses `@dnd-kit` (already installed), only inside a day. No dragging between days; use Move to day.
- **The album cover is the trip's own cover** (`deviceCovers`), so it is one slot, not two. Why: one cover to understand. The "first favorite, else first photo" default only shows on the album page and `/albums` cards.
- **The Album pill is the seventh bar item.** If it does not fit at 360px, fall back to the More page card (AC-1). This is for the build to measure.
- **Trip gone: delete or keep, no export button yet.** The export action appears when #17 ships. Why: #17 does not exist. Runner up: a disabled Export button.
- **Delete always confirms; there is no Undo and no Recently deleted.** Why: simple, and honest that there is no server copy. Runner up: a 6 second Undo.
- **Today's "Add photos" shows only on live trip days.** Why: that is when you take photos. After the trip, use the album.
- **Build approach.** The project default is Skateboard (scope header), so the first slice is an album you can add to and look at, then it grows.

## Rationale

The album is the end of the trip story and the one place a trip leaves the group and becomes yours. The privacy rule decided in specs 0001, 0002 and 0008 is that your photos never leave your device, which removes every server decision (no storage, no sync, no access control) and leaves one hard part: keeping browser storage fast, honest and safe. The decisions above follow from that.

Splitting the photo into a thumbnail row and a full image row is the main performance call: a day grid then reads only a few kilobytes per photo, so 200 photos stay light on an older phone, while the viewer loads a full image only for the photo you are looking at. Reusing the cover shrink routine and the existing `trip-album-device` database keeps this to a new table set and a new screen, not a new storage system. Reading the date inside the photo is what makes bulk adding after a trip useful; without it, 100 photos added on the plane home would all land on one day and the day grouping the scope promises would be a chore.

The risk the engineer chose to carry is the one in the Premise note: no install warning, and no export until #17. The storage line is the guard that remains, and it must say "Not protected" when `persisted()` is false. The engineer expressed a preference to leave out the install nudge; that works because spec 0011 already shows an install card elsewhere, but it means an iPhone user who never installs the app can lose the album after 7 days unused. That tradeoff is accepted and recorded under Consequences.

## Feature design

**Data model**: three new tables in the existing Dexie database `trip-album-device` (file `src/lib/device-store.ts`), added as `this.version(3).stores({...})`. Nothing is uploaded. Every row is private to the device and keyed by account.

| Table | Key | Fields | Indexes |
|---|---|---|---|
| `photos` | `id` (client UUIDv7) | `userId`, `tripId`, `day` (`YYYY-MM-DD` or null), `itemId` (or null), `bookingId` (or null), `thumb` (JPEG blob, longest side 480), `width`, `height` (of the full image), `takenAt` (`YYYY-MM-DDTHH:mm:ss` or null), `addedAt` (ISO), `caption` (string ≤500, default ''), `favorite` (boolean), `sortKey` (number), `fileName`, `fileSize` (bytes of the original), `fileModified` (ms of the original) | `[userId+tripId]`, `[userId+tripId+day]`, `[userId+tripId+fileName+fileSize]` |
| `photoFiles` | `photoId` (1:1 with `photos.id`) | `blob` (JPEG, longest side ≤2560), `size` (bytes) | none |
| `albums` | `[userId+tripId]` | `coverPhotoId` (or null), `tripName`, `startDay`, `endDay`, `updatedAt` | `userId` |

Relationships: an album has many photos through `userId+tripId` (1:N). A photo has exactly one `photoFiles` row (1:1). A photo points to at most one server item or booking by id (`itemId` or `bookingId`), with no foreign key, because those live on the server. Deleting an item leaves the photo on its day with the link cleared on next open.

Privacy map: all three tables are `private` and `deviceOnly`; nothing is `group` or `public`. Types live next to the others in `src/lib/device-store.ts`; no shared schema, no `COLLECTIONS` entry, no server index. The `albums`' `startDay` and `endDay` are copied from the trip.

**State transitions**: a photo has no lifecycle beyond existing, moving (day, item or booking), being favorited, ordered or deleted. The album cover is `coverPhotoId` null or one photo of this album.

**API surface**: none. There is no server route. The surface is a module `src/lib/album.ts` (device only):

| Function | Inputs | Output | Key errors |
|---|---|---|---|
| `addPhotos` | `files`, `userId`, `tripId`, `context` (`{ day }`, `{ itemId }`, `{ bookingId }` or none), `onProgress`, `signal` | `{ added, duplicates, unreadable: {name, reason}[], stoppedFull }` | `DeviceStorageError` |
| `usePhotos(userId, tripId)` | | live list of `photos` rows (a Dexie `liveQuery`) | |
| `getFull(photoId)` | | the full image blob | |
| `updatePhoto(id, patch)` | `caption`, `favorite`, `day`, `itemId`, `bookingId`, `sortKey` | | |
| `movePhotos(ids, day)` | | | |
| `reorderPhoto(id, beforeId, afterId)` | | | |
| `deletePhotos(ids)` | | | |
| `setAlbumCover(photoId \| null)` | | | `DeviceStorageError` |
| `ensureAlbum`, `refreshAlbum` | trip name and days | | |
| `removeAllForUser(userId)` | | | |

Pure rules (no browser calls) live in `src/lib/album-rules.ts`: day choice, sortKey, grouping into sections, duplicate test, the storage line text.

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Add | photo id | client UUIDv7 made per file |
| Add | `userId`, `tripId` | the signed in or remembered person (`session`), and the route |
| Add | `day` | AC-9: the context day, else `takenAt` date, else `file.lastModified` as a local date, else null |
| Add | context day for Today | today's date in the trip's days (the Today screen's own day) |
| Add | context day for an item or booking | the item's `startDay` or booking's `startDay`; null files under "Not on a trip day" |
| Add | `takenAt` | exifr `DateTimeOriginal`, else `CreateDate`, read from the original file; null when absent |
| Add | `sortKey` | `takenAt` as ms when present; else `addedAt` ms plus the photo's index in the batch |
| Add | `width`, `height`, full image, thumbnail | decoded from the file with `createImageBitmap`, drawn with `OffscreenCanvas` (canvas fallback) |
| Add | `fileName`, `fileSize`, `fileModified` | the `File` object |
| Add | duplicate | an existing row in the same trip with equal `fileName`, `fileSize`, and `fileModified` |
| Add | the album's `tripName`, `startDay`, `endDay` | the trip view data (saved cache when offline) |
| Sections | which days exist | every date from the trip's `startDay` to `endDay` (trip data) |
| Sections | "Not on a trip day" | photos with `day` null or outside that range |
| Section header | "Day 3" | the day's position in the trip, counted from `startDay` |
| Grid order | position | `sortKey` ascending, then `id` |
| Thumbnail | image link | `URL.createObjectURL(photo.thumb)`, released when off screen |
| Viewer | full image | `getFull(id)` for the current photo and its two neighbours |
| Viewer | item or booking name | `itemId` or `bookingId` looked up in the saved trip data; "an item that was removed" if gone |
| Attach choices | items and bookings | those whose day span includes the photo's `day` (saved trip data) |
| Storage line | photos and size | count of `photos` rows for this trip; `navigator.storage.estimate()` for used and quota |
| Storage line | protected or not | `navigator.storage.persisted()` |
| Album cover | image on trip card | `deviceCovers[userId, tripId]` (spec 0008) |
| Album cover | default image on album page | the first favorite else first photo by `sortKey` |
| Share | file | the full blob wrapped as `File([blob], fileName with .jpg, { type: 'image/jpeg' })` |
| `/albums` card | name, dates, count | `albums` row and a count of that trip's `photos` |
| Trip gone | when | the trip request answers 403 or 404 |

**Key invariants** (the build must keep these true):
- No album code imports the API client, and no photo, caption, thumbnail or count appears in a request, log, query cache, sync payload or public view.
- A `photos` row and its `photoFiles` row are written and deleted in one Dexie transaction; one never exists without the other.
- Every read and write filters by `userId`.
- `coverPhotoId` is null or names a photo of the same album; deleting that photo clears it and the matching `deviceCovers` row.
- A photo has at most one of `itemId` and `bookingId`.
- `caption` is at most 500 characters after trimming.
- The photo's stored `day` is never changed by the app on its own (trip date changes, item deletion).
- The app never deletes a photo or album without a confirm from the person (AC-18, AC-24, AC-25).

**Security model**: all private, on the device only. The only boundary is the account key on every row, which keeps two accounts on one phone apart. No server access control applies, because no server code path touches photos. The Share action is the one deliberate way out, started by the person, one photo at a time. Captions are free text up to 500 characters; show them as text, never as markup. No compliance scope.

**Configuration required**: one new dependency, `exifr` (use its small build for JPEG and HEIC dates, confirm the exact entry point when installing). One dev dependency for tests, `fake-indexeddb`, if the build wants to test the device module (tests today do not use it). No environment variables, no secrets, no server change.

**Critical test scenarios** (each maps to an acceptance criterion):
- Day rule: a photo with a taken date inside the trip files on that day; outside the trip it keeps the date and shows under "Not on a trip day"; no dates at all files on the context day, else none; a day "+" overrides the taken date. Verifies **AC-9**, **AC-26**
- Order: a batch with taken times and one without sorts by time, with the undated photo by add time; one drag changes one row; a gap under 1 renumbers the day. Verifies **AC-4**, **AC-17**
- Duplicates: adding the same file twice saves once and counts one duplicate; the same name with a different size is not a duplicate. Verifies **AC-12**
- Interrupted add: stop after 5 of 20; 5 photos stay, each with its full image; no row without its full image. Verifies **AC-10**
- Limits: 101 files adds nothing; a 60 MB file is skipped as too large; a text file renamed `.jpg` is "couldn't be read" and the rest still add. Verifies **AC-8**, **AC-11**
- Storage full: a quota error stops the batch and reports the added count; an unavailable database disables Add. Verifies **AC-14**
- Cover: set, replace and remove; deleting the cover photo clears the cover and the trip's own cover. Verifies **AC-20**, **AC-18**
- Attach: only items and bookings that cover the photo's day are offered; moving to another day detaches an item that does not cover it. Verifies **AC-16**
- Accounts: a second account on the same device sees none of the first account's photos; signed out shows nothing; sign out keeps rows; "Remove all my photos" clears only this account. Verifies **AC-23**, **AC-24**
- Trip gone: a trip answering 403 or 404 shows the notice and deletes nothing until you confirm. Verifies **AC-25**
- Privacy: nothing about photos appears in any request while adding, viewing and deleting. Verifies **AC-22**
- Offline: add, favorite, move, reorder and delete with the network off, then restart. Verifies **AC-27**
- Layout: the seven item bar at 360px, or the More page fallback. Verifies **AC-1**
- Speed and access: a day of 200 photos holds a bounded number of temporary links while scrolling; labels and touch targets pass. Verifies **AC-28**, **AC-29**

## Build plan

Skateboard (the project default): the first slice is an album you can add photos to and look at, then it grows.

1. [x] Device store: add `photos`, `photoFiles` and `albums` as Dexie version 3 with their types in `src/lib/device-store.ts`; pure rules in `src/lib/album-rules.ts` (day choice, `sortKey`, sections, duplicate test, storage text) with unit tests. Satisfies **AC-9**, **AC-12**, **AC-17**, **AC-22**, **AC-23**
2. [x] Add pipeline: `src/lib/album.ts` `addPhotos` (exifr date, decode and shrink, thumbnail, duplicate check, two at a time, one transaction per photo, stop and quota handling), reuse the persist request, install `exifr`. Satisfies **AC-8**, **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-14**
3. [x] First usable page: the Album route `/trips/$tripId/album`, the seventh bar item (with the 360px check and More fallback), header, day sections, "Not on a trip day", thumbnail grid with lazy links, empty and loading states, Add photos, progress and summary, storage line. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-7**, **AC-13**, **AC-28**, **AC-29**
4. [x] Viewer: `?photo=` address, scroll snap swipe, keyboard, close, full image loading for neighbours, caption and favorite, delete with confirm. Satisfies **AC-6**, **AC-15**, **AC-18**, **AC-29**
5. [x] Organise: move to day, attach and detach item or booking, Favorites chip, Select mode with bulk favorite, move and delete, Reorder with `@dnd-kit`. Satisfies **AC-16**, **AC-17**, **AC-21**
6. [x] Cover and share: "Use as album cover" and its link to `deviceCovers`, default cover rule, Share with "Save a copy" fallback. Satisfies **AC-19**, **AC-20**
7. [x] Entry points: Today "Add photos" on live days, Photos row in the item sheet and booking details, day "+" buttons. Satisfies **AC-7**, **AC-21**
8. [x] Albums and trip gone: `/albums` page and account menu entry, `albums` row refresh, the trip gone notice, "Remove all my photos from this device", account scoping and the offline remembered person. Satisfies **AC-23**, **AC-24**, **AC-25**, **AC-26**, **AC-27**
9. [ ] Tests and device check: unit tests for the rules, device module tests (with `fake-indexeddb` if added), and a hand check on one Android and one iPhone for add, persist, offline and the 360px bar. Satisfies **AC-1**, **AC-10**, **AC-14**, **AC-22**, **AC-27**, **AC-28**

## Consequences

**Positive**:
- Your photos are private by construction: no server code can leak them.
- No new infrastructure, no sync, and it works with no signal.
- Photos land on the right day without manual sorting, and the grid stays light on older phones.
- One cover slot, shared with the trip cover, keeps the app consistent.

**Negative / tradeoffs**:
- Photos live in one browser on one device. Clearing site data, an iPhone Safari wipe on an app left uninstalled for 7 days, or losing the phone loses the album until #17 gives you a backup.
- You chose not to add an install warning, so the storage line is the only guard.
- Photos are shrunk to 2560 px, so the album is not an archive of originals.
- A seventh bar item may not fit a 360px phone; the fallback hides the album behind More.
- Reading dates from files is imperfect: a photo with no date information, or one sent through a chat app that strips it, falls to the file's modified time and can be filed on the wrong day.
- A second dependency (exifr) is added to a project that has kept dependencies few.
- Hand ordering adds a drag screen and a renumbering rule.
- No Undo on delete.

**Neutral**:
- Spec 0002's device table sketch names the database `trip-album` and keeps one blob per photo; this spec supersedes that sketch for the tables (the real database is `trip-album-device`, and `bookingId` plus `photoFiles` are new). A small edit to 0002 is needed.
- Spec 0008's rule that device cover rows for trips no longer in your list are removed on load still applies; the album keeps its own `coverPhotoId`, so the album is unaffected.
- This feature adds no reminders or notifications.

## Follow-up

- [ ] Update scope row #16: the "Done when" mentions the browser keeping storage; also state "from your gallery" (not a camera button), the Album tab, `/albums` and the storage line. This skill does it once, right after you confirm this spec.
- [ ] `/sync` after the build: fix spec 0002's device tables and database name, and add this spec's tables to the data model summary.
- [ ] Build #17 (album backup export) soon after this: without it the album has no way out. When #17 ships, add Export to the trip gone notice (AC-25) and the `/albums` menu.
- [ ] Measure the seven item bar on a 360px phone during slice 3; if it does not fit, use the More card fallback (AC-1) and record it here.
- [ ] Check the exifr small build reads HEIC dates on an iPhone before relying on it; if not, use the full lite build or fall back to the file's modified time.
- [ ] Decide at build time whether to add `fake-indexeddb` for device module tests (a dev only dependency), or keep those checks to the hand device test.
- [ ] If you later want an install warning or a "backup reminder", it can be added as a new feature; the storage line already reports protected or not.
- [ ] The share link (#19) must still leave photos out; nothing here changes that.
