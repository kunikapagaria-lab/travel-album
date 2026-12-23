# 0029 · Attach a ticket offline

**Status**: Decided by the owner
**Date**: 2026-12-23
**Authorized by**: Kunika, in conversation ("yes, start on it with your suggestions")

## Decision
Picking a ticket file never needs a signal. The file is kept on the phone at once and goes up later, the same idea as
album photos (spec 0022) but for a booking's files (spec 0007). Before, files lived in the tab's memory and "Add files"
was off without a signal, so a reload or a closed app lost them.

## How it works
- A new IndexedDB table `fileOutbox` (device store version 5) holds each picked file with its own client made id (the
  attachment id), the account, trip, booking, name, type, size, `state` (`waiting` or `failed`), `tries`, `nextTry`.
- `src/lib/file-outbox.ts` sends one file at a time, only online: ask for a signed link, PUT to storage, confirm (the
  same three steps as before). It runs on adding, on coming online, when a trip's queued changes finish, and at app start.
- **Waits for its booking.** A file is held while its trip still has queued changes, because the booking may not exist on
  the server yet.
- **Retries** wait 2 s, doubling to 5 min (`backoffMs`, spec 0022). After 5 failed tries in a row the file shows
  "Couldn't upload" with Retry and Remove.
- **Safe to repeat.** If the server says the file id is already taken, the upload had finished and only its answer was
  lost, so the file is done.
- **Gone targets.** If the booking was deleted, or you are no longer in the trip, the file is dropped with a short toast.
  Other refusals (too many files, bad type) stop the file and show the reason.
- The decisions live in `src/lib/file-outbox-rules.ts` (tests in `tests/file-outbox-rules.test.ts`).

## What people see
- Booking form: "They are kept on this phone and upload when there is a signal."
- Booking details: a waiting file reads "Waiting to upload · 1.2 MB · only on this phone" (or "Waiting for a signal"),
  opens in the viewer from the phone copy, and can be removed. Once uploaded it becomes a normal file, and the existing
  offline download then saves its copy.
- Sync bar: "Offline · 2 files waiting", and "2 files waiting" with a spinner while online.
- Not enough space on the phone: the file is refused with "Not enough space on this phone to keep <name>".

## Cleanup and privacy
- Leaving or deleting a trip, or deleting a booking, removes its waiting files from the phone.
- Sign out warns ("1 change and 2 files haven't reached the server yet and will be lost") and then clears them.
- Companions see nothing until the upload finishes. Rows are filtered to the signed in account.

## Not in this spec
Larger files or more types, documents such as visas (next), companions seeing a file before it is uploaded.
Phones short of space may let the browser clear site storage, so a waiting file is not a backup.
