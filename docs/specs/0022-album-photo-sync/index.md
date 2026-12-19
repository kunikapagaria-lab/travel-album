# 0022. Album photo sync

**Date**: 2026-12-19
**Status**: In Progress

## Summary

Your album photos now back up to your own account and show up on every device you sign in on. A photo is still saved on the phone first, so adding stays instant and works with no signal. A background upload then sends it to cloud storage and a small record to the database. Each account gets 3 GB. At 80% the album warns you, and once the space is full, adding photos is blocked until you delete some. Photos stay private to you. This replaces the old rule that photos never leave the device (spec 0016, AC-22).

## Requirements

**User stories**:
- As a traveller, I want my photos on my account, so a second phone or a replaced phone shows the same album.
- As a traveller, I want adding photos to stay instant and work offline, so the trip is never slowed by upload speed.
- As a careful person, I want a clear warning before my space runs out, and a hard stop at the limit, so nothing silently fails.
- As a private person, I want my photos visible only to me, never to trip companions.

**Acceptance criteria**:

*What syncs*
- **AC-1**: Each photo has a cloud copy of its full image (at most 2560 px, JPEG, as saved today) and its preview (480 px), plus a record with trip, day, caption, favorite, order key, link to an item or booking, original file name, size, time taken and time added.
- **AC-2**: A photo is saved on the phone first (spec 0016 AC-10 unchanged), shown at once, and marked "Waiting to upload". Adding never waits for the network.
- **AC-3**: Uploads run in the background when online, two at a time, in order of newest trip first. They resume after the app closes, and after a failure retry with growing waits (up to 5 minutes between tries). A photo shows a small "Backed up" or "Waiting" state in its viewer, and the album footer shows "N waiting to upload" while any remain.
- **AC-4**: Photos already on the phone when this ships upload on their own, with no button. Newest trip first. Progress shows in the footer line from AC-3.
- **AC-5**: Caption, favorite, day, link, order and cover changes sync to every device. The newest change wins, judged by the server time of the change. Reordering a day sends only the photos whose order key changed.
- **AC-6**: Deleting a photo deletes it everywhere. The confirm text says: "Delete this photo? It will be removed from all your devices and can't be brought back." The cloud files are removed and the space is freed.

*Other devices*
- **AC-7**: A device with no copy of a photo shows its preview first (downloaded and kept), and downloads the full image when the viewer opens it, then keeps it. A photo you have opened works offline afterwards. Full images are never bulk downloaded in the background.
- **AC-8**: The album list refreshes when the app opens, when the album opens, when the phone comes back online, and after this device finishes an upload. It asks only for changes since the last refresh.
- **AC-9**: The same photo added on two devices is kept once. A photo is a duplicate when the same account and trip already hold one with the same file name, file size and file modified time (spec 0016 AC-12); the second device adopts the existing record and discards its own upload.
- **AC-10**: Albums of trips that are gone, or that you left, stay visible with the saved trip name and days (spec 0016 AC-25), and their photos still sync.

*Space limit*
- **AC-11**: Each account may hold up to 3 GB of photo files (full images plus previews, as stored). The limit and the 80% warning point are constants in `shared/limits.ts`.
- **AC-12**: At 80% or more the album shows "You've used N GB of 3 GB" with a short hint to delete photos or export. Below 80% the footer shows only the plain count.
- **AC-13**: When used space plus the new photo would pass 3 GB, adding is blocked altogether. The Add photos button is disabled with "Your cloud space is full. Delete photos to add more." A batch in progress stops at the first photo that does not fit; photos already added stay, and the summary says how many were added and how many were not.
- **AC-14**: Deleting photos frees space at once, and the Add button works again. The limit is checked on the server and cannot be passed by two devices uploading at the same moment.
- **AC-15**: Offline, the phone uses the last known usage. If it says full, adding is blocked as in AC-13. If the server later refuses a photo as over the limit, that photo stays on the phone marked "Not backed up, cloud space full" and uploads again after space is freed.

*Privacy and failures*
- **AC-16**: Only the person who uploaded a photo can list, read, change or delete it. Companions and other accounts get "not found". No photo, file link or count appears in any trip view, invite preview, shared itinerary, notification or sync payload of trip data.
- **AC-17**: File links are signed, last 5 minutes, and are made only after the owner is checked. Cloud keys are `photos/{userId}/{tripId}/{photoId}/full.jpg` and `.../thumb.jpg`, never under the trip prefix, so deleting a trip never deletes photos.
- **AC-18**: If storage is not set up or the server is down, nothing is lost: photos stay on the phone with state "Waiting to upload", and the album works as before.
- **AC-19**: Signing out on a phone keeps nothing synced readable by the next person: the device photo tables are keyed by account (spec 0016 AC-23) and the sync state is cleared for that account on sign out, as the other saved data is (spec 0011).
- **AC-20**: The album export (spec 0017) still works and reads the device copies; photos not yet downloaded are fetched first, with progress, or listed as left out (AC-17 of that spec).

## Decision

**Chosen option**: Option 1: Phone first, background upload to R2, records in MongoDB

Keep the phone database as the working copy, and mirror it to your own cloud storage with a small sync layer.

**Implementation skills**: `mongodb` (`mongodb/agent-skills`, `.claude/skills/mongodb/`) · `mongodb-connection` (`mongodb/agent-skills`, `.claude/skills/mongodb-connection/`)

## Feature design

**Data model sketch** (new MongoDB collections, server side):

`albumPhotos`

| Field | Type | Notes |
|---|---|---|
| `_id` | string | The photo id the phone made (UUIDv7) |
| `userId` | string | Owner. Every query filters by it |
| `tripId` | string | Plain id, no membership needed |
| `day` | string or null | `YYYY-MM-DD` |
| `itemId`, `bookingId` | string or null | Link, as on the phone |
| `caption` | string | up to 500 |
| `favorite` | boolean | |
| `sortKey` | number | |
| `width`, `height` | number | |
| `takenAt` | string or null | |
| `addedAt` | string | |
| `fileName`, `fileSize`, `fileModified` | string, number, number | Duplicate rule (AC-9) |
| `fullBytes`, `thumbBytes` | number | Counted against the limit |
| `state` | `pending` or `ready` or `deleted` | `pending` until upload is confirmed; `deleted` is a tombstone |
| `updatedAt` | string | Server time of the last change |
| `cursor` | number | Per user increasing number, for "changes since" |

Indexes: `{userId, cursor}`, unique `{userId, tripId, fileName, fileSize, fileModified}` on non deleted photos.

`photoUsage`: `{_id: userId, bytes, cursor}`. `bytes` counts `ready` and `pending` photos. `cursor` is the last handed out number.

Device (Dexie, version 3): `AlbumPhoto` gains `sync: 'local' | 'ready'`, `updatedAt`, and `rev` (the server cursor it matches); a `photoSync` table holds `{userId, cursor, usage}`; a `photoOutbox` table holds pending changes `{id, photoId, kind: upload | patch | delete, payload, tries, nextTry}`. `PhotoFile` is unchanged and may be missing for a photo not yet opened.

**State transitions**: device photo `local` (saved, not uploaded) → `ready` (confirmed in the cloud). Server photo `pending` → `ready` → `deleted`. A `pending` photo with no confirm after 1 hour is removed and its space returned.

**API surface** (all under `/api/photos`, signed in only):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/usage` | GET | none | `{bytes, cap, warnAt}` | session | 401 |
| `/` | GET | `since` cursor | changed records (with tombstones), new cursor, usage | session | 401 |
| `/` | POST | photo id, metadata, `fullBytes`, `thumbBytes` | record, two signed PUT links | session | 409 `photo_quota`, 409 `duplicate` (returns the existing record), 422 |
| `/:id/confirm` | POST | none | record in state `ready` | session | 404, 409 when a file is missing or its size differs |
| `/:id` | PATCH | any of day, link, caption, favorite, sortKey | record | session | 404, 422 |
| `/:id` | DELETE | none | 204 | session | none for a repeat (idempotent) |
| `/:id/url` | GET | `kind` full or thumb | signed GET link | session | 404 |

**Value sourcing**:

| Action | Value produced or displayed | Source |
|---|---|---|
| Upload request | Cloud keys | derived from session user id, `tripId` and photo id (AC-17) |
| Upload request | Limit check | `photoUsage.bytes` plus the two byte sizes sent, against `LIMITS.photoCapBytes` in `shared/limits.ts` |
| Upload confirm | Real file sizes | `headObject` on each key, never the client's claim |
| List | Changes since | `cursor` kept on the device in `photoSync`, handed out by the server |
| Footer | Used space and warning | `usage` from the list or `/usage`, warn at `LIMITS.photoWarnBytes` |
| Patch | Newest wins | server time stamped in `updatedAt` |
| Duplicate check | Match | file name, file size, file modified time, as spec 0016 AC-12 |
| Delete | Space freed | `fullBytes + thumbBytes` of the stored record |

**Key invariants**:
- Used bytes never pass the cap: reserving space is one atomic update on `photoUsage` that only succeeds if `bytes + new <= cap`.
- A photo's `userId` never changes. Every read and write filters by the session user.
- A `ready` photo always has both files in storage (confirm checks them).
- A deleted photo keeps only its tombstone (id, owner, trip, `updatedAt`), so other devices learn of it.

**Security model**: owner only on every route and every signed link. No trip membership check, no sharing. The shared itinerary, invite preview and trip sync payload never read these collections. Photo content is personal data, so keys never appear in logs.

**Configuration required**: none new. Uses the existing R2 variables and MongoDB connection. `LIMITS.photoCapBytes` (3 GB) and `LIMITS.photoWarnBytes` (80%) in `shared/limits.ts`.

**Critical test scenarios**:
- Happy path: add on phone A, it uploads, phone B refreshes and shows the preview, opens the full image, verifies **AC-1, AC-7, AC-8**.
- Limit: used space 2.99 GB, a 2 MB photo is refused with `photo_quota`, a delete then frees space, verifies **AC-11, AC-13, AC-14**.
- Race: two uploads that together pass the cap, exactly one succeeds, verifies **AC-14**.
- Duplicate across devices: same file added on both, one record, verifies **AC-9**.
- Delete on A, tombstone reaches B, B removes its copy and files are gone from storage, verifies **AC-6**.
- Offline add, then reconnect, verifies **AC-2, AC-3, AC-15**.
- Another account asks for the photo, gets 404, verifies **AC-16**.

## Build plan

Approach: Skateboard. The first slice is one photo going up and showing on a second device with the limit in place; edits, deletes and migration follow.

1. [x] Add the limit constants, the `albumPhotos` and `photoUsage` collections, indexes and the `pnpm db:indexes` entries, satisfies **AC-11, AC-16**
2. [x] Server: `/usage`, `POST /` (atomic reserve, duplicate answer, signed PUT links), `/:id/confirm`, `/:id/url`, with route checks and an in memory storage test, satisfies **AC-1, AC-9, AC-11, AC-13, AC-14, AC-16, AC-17**
3. [x] Server: `GET /` with cursor and tombstones, `PATCH`, `DELETE` (frees space, removes files, idempotent), and the stale `pending` clean up, satisfies **AC-5, AC-6, AC-8, AC-14**
4. [x] Device: Dexie version 3 (`sync` state, `photoSync`, `photoOutbox`), satisfies **AC-2, AC-19**
5. [x] Device: upload worker (queue, two at a time, retries, resume, newest trip first), then wire "adding a photo" to enqueue, satisfies **AC-2, AC-3, AC-15, AC-18**
6. [x] Device: refresh puller (app open, album open, online event), previews kept, full image on open, satisfies **AC-7, AC-8, AC-10**
7. Device: patch and delete outbox for caption, favorite, day, link, order, cover and delete, with the new confirm text, satisfies **AC-5, AC-6**
8. [x] Album UI: usage footer, 80% warning, blocked Add button and batch stop, per photo state, satisfies **AC-3, AC-12, AC-13**
9. [x] Existing photos: first run enqueue of every `local` photo with progress, satisfies **AC-4**
10. [x] Export reads missing full images first, satisfies **AC-20**
11. Update spec 0016 (AC-22 and its "never uploaded" wording) and the scope, check against the real database with `check:photos`, satisfies **AC-16, AC-17**

## Consequences

**Positive**:
- The album survives a lost phone or cleared browser, and shows on every device.
- Adding stays instant and offline first.
- The hard cap keeps you inside the free 10 GB.

**Negative / tradeoffs**:
- Photos now leave the device. This reverses a settled product decision (spec 0016 AC-22, scope "photos stay only on your device").
- Delete is permanent everywhere, so a mistake cannot be undone on another device.
- The 3 GB cap blocks adding when full, even though the phone could still hold more. Companions still do not see your photos.
- More moving parts: an outbox, a cursor, and clean up of half finished uploads.

**Neutral**:
- Spec 0016 and the scope text about "never uploaded" become out of date and are updated in the last build task.
- iPhones do not reveal whether the connection is Wi-Fi, so uploads use any connection.

## Follow-up

- [ ] Show photos to trip companions (per photo or per album sharing).
- [ ] Remove a person's photos and files when they delete their account.
- [ ] Raise the cap by changing one constant if the free 10 GB allows it.

## Rationale

See [rationale.md](rationale.md).

## Migration plan

**Strategy**: no migration needed on the server (new collections). The device database gains a version 3 that adds fields and tables without touching existing rows.
**Phases**:
1. Ship the server routes and the device database upgrade with the upload worker turned on by the same release.
2. Existing photos upload in the background (AC-4) after the first sign in on the new version.
**Rollback**: revert the app. The new collections and the cloud files are harmless extras, and the phone copies are untouched because nothing deletes a device photo that has not been confirmed.
**Risks**: a very large existing album uploading on mobile data; a half finished upload leaving an orphan file (cleaned by the 1 hour rule); a bug in delete removing the wrong record, so every delete filters by session user and id.
