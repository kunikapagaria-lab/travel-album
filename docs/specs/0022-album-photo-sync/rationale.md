# 0022 Rationale: Album photo sync

## Context

Spec 0016 kept photos only in the browser (Dexie), never sent anywhere. That protects privacy and works offline, but a cleared browser or a lost phone loses the whole album, and a second device sees nothing. The export (spec 0017) is only a manual copy. The user now wants uploads tied to the account so every device shows the same album, and wants a hard stop when a storage limit is reached.

The app already has pieces to reuse: Cloudflare R2 with signed links (spec 0007), MongoDB, the offline queue (spec 0011) and the on device photo tables. R2 gives 10 GB free with no download fees, shared by every account. Photos are already shrunk to 2560 px (about 1 MB), so 3 GB is roughly 3,000 photos.

The trade is privacy and complexity: photos leave the device, and two devices can now change the same record.

## Options considered

### Option 1: Phone first, background upload to R2, records in MongoDB (chosen)

The phone keeps its copy and queue. A worker uploads files to R2 through signed links and a small record to MongoDB. Other devices pull changes by cursor and fetch full images on demand.

**Pros**:
- Adding stays instant and offline.
- Reuses R2, signed links, MongoDB and the queue pattern.
- Atomic space reservation makes the cap exact.

**Cons**:
- New collections, routes and a sync layer to build and test.
- Delete and edits need conflict rules.

### Option 2: Upload only, no editing sync

Photos copy to the cloud as a backup, and other devices see them, but captions, order and deletes stay per device.

**Pros**:
- Much simpler, no conflicts.

**Cons**:
- Devices drift apart, which defeats "same album everywhere".
- Space is never freed by a delete on another device.

### Option 3: Cloud first, no local copy

Every photo goes to R2 at once and devices only cache.

**Pros**:
- One source of truth.

**Cons**:
- Adding needs a signal, and fails on a trip with bad coverage.
- Throws away the working offline album.

## Rationale

Option 1 keeps the offline first behaviour that makes the album useful while travelling and adds the account copy the user asked for. Option 2 saves effort but breaks the main goal, an identical album on every device. Option 3 fails exactly where the app is used most, on the road. The cap is enforced on the server with one atomic update, because two phones uploading at once is the one case a client side check cannot cover. Photos stay owner only and outside the trip prefix, so the privacy rules for trip data and the shared itinerary are untouched and a deleted trip cannot take photos with it.

Last write wins is enough because one person owns the album and rarely edits the same photo on two devices at the same time. Delete is permanent everywhere because the stated aim is to free space and keep devices equal; the confirm text says so plainly.

## Cover sync (added 2026-12-20)

Spec 0022 first said cover changes sync (AC-5) but gave the server no place to keep a cover, so the build left it out. The question was where the cover lives.

- **A flag on the photo record (chosen).** Setting a cover changes the photo, and clears the flag on the previous cover. Both rows get new cursors, so the change feed devices already read carries covers with no new route or feed. Cost: two writes, and a race can briefly leave two flagged photos, which every device resolves the same way (newest wins).
- **A separate record per album.** One record per account and trip names the cover photo. Reading is cleaner and there is no race, but it needs its own cursor and feed and a merge with the photo list on every pull, and the album would need its own delete and clean up rules.

The flag wins because the project already has one change feed with tombstones, and one more field on it is the smallest change that keeps every device in step. How the cover image reaches another phone was decided by you: one full image downloads on its own at refresh, because the trip card needs the same sharp cover as the first phone, and it is one image per change. A synced cover only replaces a phone's own trip cover when it is newer, so a cover you chose later on that phone is not overwritten, and the same rule clears the copy when the cover is removed.

## References

**Project sources**:
- Spec 0016 (device album), 0017 (export), 0007 (R2 files), 0011 (offline queue), 0001 (stack)
- `server/storage/` (R2 signed links and the in memory fake)

**Practices and standards**:
- Cursor based incremental sync with tombstones for deletes
- Atomic conditional update for quota reservation
