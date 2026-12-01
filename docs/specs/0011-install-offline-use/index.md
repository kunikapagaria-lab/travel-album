# 0011. Install and offline use

**Date**: 2026-12-01
**Status**: In Progress

## Summary

This spec makes Trip Album work with no signal and nudges people to install it on their phone. Every trip you belong to is saved on the phone, ticket files for upcoming trips download in the background, and plan edits you make offline wait in a queue and send themselves when the signal returns. A new sync call uses a per trip revision number (a counter that goes up on every change) so the phone only downloads trips that actually changed. Most of the groundwork is already in place from Release 1, so this is mainly wiring on the phone plus one small server addition.

## Requirements

**User stories**:
- As a traveller, I want every trip, its itinerary, bookings, contacts and Today view to open on my phone with no signal, so I can use it on a plane, abroad, or in a dead zone.
- As a traveller, I want my tickets already on my phone before I leave, so I can show them at the gate without data.
- As a companion, I want to edit the plan while offline and trust that it reaches the group later without wiping anyone else's changes.
- As a phone user, I want the app on my home screen, so it opens like an app and iPhone does not wipe my saved data.

**Acceptance criteria**:

*Install*
- **AC-1**: When the app is not installed, the trips home shows a dismissible install card. Where the browser offers its own install dialog (Android Chrome, desktop Chrome or Edge), the card's button opens it. On any iPhone or iPad browser (including iPad Safari, which reports a desktop user agent) it shows a short guide: tap Share, then Add to Home Screen. On a browser with neither (for example Firefox on desktop) the card is not shown. Dismissing hides the card for 30 days. It never shows inside the installed app.
- **AC-2**: The account menu has an "Install app" entry that opens the same install dialog or guide. It shows whenever the app is not installed and an install path exists, and ignores the card's 30 day dismissal.

*Opening offline*
- **AC-3**: After one successful sync while online, the trips list and every trip you belong to (trip details, itinerary, bookings, contacts, and the Today view) open with no signal, including after the app or the phone restarts.
- **AC-4**: Opening the app offline uses the last known signed in person (as today, spec 0004). The first time the server is reachable and says you are signed out (for example an expired session), the queue pauses, the saved trip data, saved ticket files, file statuses and failed changes are cleared, and you go to sign in. Your waiting changes are kept: if the same person signs in again they send as normal; if a different person signs in they are discarded.
- **AC-5**: Signing out on purpose, or a different person signing in on the same phone, clears everything this feature stores, including waiting changes (the sign out confirm says how many will be lost). A new app version never reuses an old saved data cache (the cache `buster`, defined below), but waiting changes survive an app update.

*Editing offline*
- **AC-6**: While offline you can create, edit, delete, reorder and tick done itinerary items; create, edit and delete bookings and contacts; edit trip details, day notes and stage; add categories; and create a trip. Each change shows on screen at once and survives an app restart.
- **AC-7**: When the connection returns, queued changes send themselves in the order you made them within each trip, without you doing anything. A create sent twice still makes one record (creates are already idempotent, spec 0001).
- **AC-8**: While offline these actions are disabled and show "Needs a connection": invite, reset invite link, join by invite, remove member, hand over, leave, delete trip, upload a file, delete a file.
- **AC-9**: Conflicts resolve last write wins per field: if you change an item's time offline and a companion changes its notes, both changes survive. If you both change the same field, the change that reaches the server later wins.
- **AC-10**: A 404 on replay is handled by what the change was. A delete that gets 404 counts as done (it was already gone). An edit, move or tick done on a record that was deleted meanwhile is dropped, and a toast says "<name> was deleted by someone else, your change wasn't saved". If the whole trip is gone, the change is handled as AC-15.
- **AC-11**: If the server rejects a queued change (403, 409, 422, or a server error that still fails after 3 tries), the change moves to a "Didn't sync" list showing what it was and why it was refused. Any later waiting changes to the same record move with it, grouped under it, so they do not show a misleading "deleted" toast. From the list you can retry (the group re-sends in order) or discard. A failure never rolls the screen back to old saved data; the trip just refreshes on the next sync. A network failure is never a rejection: the change stays queued and never uses up a try. A 401 pauses the queue (AC-4).
- **AC-12**: A slim bar at the top shows "Offline" with the number of waiting changes while offline, "Syncing…" while changes are sending or a sync request is in flight, and a link to the "Didn't sync" list when it is not empty. It is hidden when you are online with nothing waiting, sending or failed.

*Staying in sync*
- **AC-13**: Every change to a trip, its items, bookings, attachments, contacts or members (through any write path, not only `tripScope`) increases that trip's revision number, and the increase happens after the change is saved.
- **AC-14**: The app syncs when it opens, when you switch back to it, when the connection returns, after the queue finishes sending, and every 2 minutes while it is open on screen. A sync downloads full data only for trips whose revision changed, and tells the phone which trips you are no longer in. Screens no longer refetch saved data on their own; the sync is the one refresh path.
- **AC-15**: A trip you are no longer in (removed, left, or deleted) disappears from the phone with its saved ticket files and its failed changes, and a toast says so if it had changes waiting.
- **AC-16**: A sync never overwrites a trip that has changes waiting or sending, either when the request starts or when the result arrives. That trip refreshes on the next sync after its queue is empty. A trip with waiting changes is never treated as gone (so a trip created offline is not deleted before it reaches the server). The trips list is merged, not replaced: cards for trips with waiting changes, and trips that exist only on the phone, are kept.

*Ticket files offline*
- **AC-17**: Files attached to bookings of ongoing trips, and of trips starting within the next 30 days, download to the phone in the background on any connection, nearest trip first, and open from the phone with no signal (and without using data when online). They open in a viewer inside the app (image, or PDF), with a download button as a fallback, because opening a new tab is unreliable in the installed iPhone app.
- **AC-18**: Each file shows a small "Saved offline" tick when it is on the phone, and "Not saved offline" when the download failed, the phone was out of space, or the trip is past cleanup. Offline, a file that is not saved says "Not available offline".
- **AC-19**: If the phone runs out of space, trip data still saves: a file that does not fit is skipped and marked "Not saved offline", and if the data cache itself cannot be saved, saved files are removed (trip furthest in the future first) until it fits. The app asks the browser for persistent storage.
- **AC-20**: Saved files are removed 7 days after their trip's last day. If the trip's dates move later, the cleanup date moves with them. A file deleted from a booking is removed from the phone on the next sync.

## Decision

**Chosen option**: Option 1: TanStack Query cache saved in Dexie, queued paused changes, and a revision based sync call

Save the existing TanStack Query cache and its paused changes into the existing Dexie device database, fill and refresh it for all your trips through one new `POST /api/sync` call keyed by a per trip `rev` counter, and store ticket files as Blobs in Dexie.

The full reasoning and the options weighed are in [rationale.md](rationale.md).

## Feature design

**Data model sketch**:

Server (MongoDB):

| Collection | Field | Type | Rule |
|---|---|---|---|
| `trips` | `rev` | int, required | Starts at 1 on create. `$inc: { rev: 1 }` after every successful write to the trip or any trip scoped record. Existing trips are backfilled to 1. |

Phone (Dexie `device-db`, version 1 to version 2; the existing `deviceCovers` and `deviceSettings` tables stay untouched):

| Table | Primary key | Fields | Indexes |
|---|---|---|---|
| `queryCache` | `id` (always `'app'`) | `client` (the dehydrated TanStack queries only), `buster`, `savedAt` (ISO string) | none |
| `pendingChanges` | `id` (always `'app'`) | `userId` (whose changes these are), `mutations` (the dehydrated paused and pending mutations), `savedAt` | none |
| `offlineFiles` | `attachmentId` | `tripId`, `bookingId`, `blob` (Blob), `contentType`, `size` (bytes), `savedAt`, `keepUntil` (`YYYY-MM-DD`) | `tripId`, `keepUntil` |
| `fileStatus` | `attachmentId` | `tripId`, `state` (`'saved' \| 'failed' \| 'skipped'`), `reason` (string or null), `at` | `tripId` |
| `failedChanges` | `id` (UUIDv7) | `tripId`, `mutationKey` (array), `variables` (the original input), `label` (e.g. "Edit 'Louvre visit'"), `reason` (server message), `status` (HTTP status or null), `failedAt` | `tripId` |

Relationships: one trip has many `offlineFiles`, `fileStatus` and `failedChanges` rows (by `tripId`). `offlineFiles` and `fileStatus` map 1:1 to a server attachment by `attachmentId`. These tables hold one person's data only, not split by user. Clearing rules: a 401 or new app version clears `queryCache` (and, on 401, the file and failed tables) but keeps `pendingChanges`; an explicit sign out or a different `userId` signing in clears all five (AC-4, AC-5).

The queue is saved separately from the data cache on purpose: the data cache is thrown away whenever the app version changes, but your unsent edits must not be.

Cache `buster` (the tag that makes an old saved cache unusable): `${userId}:${APP_VERSION}`, where `APP_VERSION` is the `version` from `package.json`, injected at build time with Vite `define` as `import.meta.env.VITE_APP_VERSION`. It does not exist yet; this spec adds it.

Sync revisions on the phone: a saved query `['syncRevs']` holding `Record<tripId, rev>`, written only from `changed[*].rev` in a sync response. A trip skipped because it had waiting changes keeps its old entry, so the next sync fetches it again.

Install card dismissal lives in `localStorage` key `installCardDismissedAt` (a per viewer convenience; losing it just shows the card again).

**State transitions**:

A queued change (TanStack mutation):
`pending (sending)` → `success` (removed)
`pending` → `paused` (offline, network failure, or 401) → `pending` on reconnect or re-sign in as the same person
`pending` → `success` (delete answered 404) · `dropped` (edit answered 404, toast, AC-10) · `gone` (trip answered 404, AC-15)
`pending` → `failed` (403, 409, 422, or 5xx after 3 tries; later changes to the same record id follow it) → row in `failedChanges` → `retry` (rebuilt with `mutationCache.build` from the registered defaults, back to `pending`) or `discarded` (row deleted; screen keeps showing what it shows until the next sync)

Retry rule for every mutation: `retry: (count, error) => isNetworkError(error) || (is5xx(error) && count < 3)`, delay doubling from 1 second up to 30 seconds. `isNetworkError` means the `fetch` threw (a `TypeError`), whatever `navigator.onLine` says; it never counts toward the 3. On replay failure, `onError` never restores the saved `onMutate` snapshot (it may be hours old); it only marks the trip for refresh.

A ticket file on the phone (`fileStatus.state`):
`(none)` → `saved` | `failed` (network or server) | `skipped` (out of space). `failed` and `skipped` retry on the next sync. Any state → removed when past `keepUntil`, when the attachment is gone, or when the trip leaves the phone.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/sync` | POST | `have: Record<tripId, rev>` (req, may be empty; the phone leaves out trips with waiting changes) | `trips: TripCard[]` (the full trips list, as `GET /api/trips`); `changed: { trip: TripView, items, bookings, contacts, rev }[]` for trips whose `rev` differs from `have` or are missing from it; `gone: tripId[]` for ids in `have` you no longer belong to | signed in session | 401 (signed out, AC-4); 422 malformed `have` |

Server read order inside `/api/sync` (required): read each trip document (with its `rev`) first, then its items, bookings and contacts. Reading records first would let a write plus bump land in between, handing the phone the new `rev` with old data, and it would never see that change.
| `/api/trips/:id/attachments/:attachmentId/url` | GET (existing) | path params | `url` (short lived signed R2 link) | trip member | 404 deleted; 403 not a member |

`changed[*].items`, `bookings` and `contacts` are exactly what the existing `listItems`, `listBookings` and `listContacts` return for the caller (same privacy projection), and `trip` is exactly what `GET /api/trips/:id` returns. No other endpoint changes; existing writes keep their current shapes and their partial field patches.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Sync request | `have` revisions | The saved `['syncRevs']` query, minus trips that `hasWaitingChanges(tripId)` |
| Sync, `have`, `gone`, list merge | "has waiting changes" | one helper `hasWaitingChanges(tripId)`: any mutation in `mutationCache` with `scope.id === 'trip:<tripId>'` that is pending or paused, checked when the request starts and again when the result is applied |
| Apply sync to `['trips']` | merged list | server `trips`, but the cached card wins for trips with waiting changes, and cards present only on the phone are kept |
| Offline create or edit | the record shown on screen | one `buildOptimistic<Kind>(input, cached, trip, userId, now)` per kind (trip, item, booking, contact) in `shared/domain`, reusing the server's own rules: item `sortKey` via the same `lastKeyIn`, start and end times via the same time helpers, `updatedBy` and `ownerId` from the signed in user, `attachments: []` for a new booking, and for a new trip the caller as owner member, the default categories and the initial stage. The server's answer replaces it on success |
| Mutation key and variables | which trip a restored change belongs to | keys become kind plus action only (`['items','create']`, `['bookings','update']`, `['trip','day']`, …), registered once with `setMutationDefaults`; every variables object carries `tripId`, and `scope.id` is `trip:${variables.tripId}` (a new trip uses its own new id, so its later item creates queue behind it) |
| Retry from "Didn't sync" | the function to run | `mutationCache.build(queryClient, { mutationKey, scope })` then `execute(variables)`, using the registered defaults |
| Offline status bar | "Syncing…" | `useIsMutating() > 0` or a sync request in flight flag |
| Sync response | which trips changed | `trips.rev` compared with `have` |
| Sync response | `gone` | ids in `have` where the caller is not in `trip.members` or the trip no longer exists |
| Apply sync | cache entries | `setQueryData` on the existing keys `['trips']`, `['trip', id]`, `['items', id]`, `['bookings', id]`, `['contacts', id]` |
| Queue order (AC-7) | order per trip | TanStack mutation `scope: { id: 'trip:<tripId>' }` (runs one at a time per scope) |
| Offline status bar | waiting count | count of paused or pending mutations in `mutationCache` |
| Offline status bar | online or offline | TanStack `onlineManager` (fed by browser online and offline events) |
| Failed change row | `label` | a `describe(variables, queryClient)` function registered with each mutation's defaults, reading the record's title from the cache (falls back to the record kind, e.g. "Edit an item") |
| Failed change row | `reason`, `status` | the typed `ApiError` message and HTTP status from the API wrapper |
| 404 toast | `<name>` | same `describe` function |
| Which trips get files (AC-17) | today's trip day | the same today helper Today view uses (spec 0010): `trip.endDay >= today` and `trip.startDay <= today + 30 days` |
| Opening a saved file | what to show | in app viewer: `<img>` for images, `<iframe>` for PDF, from `URL.createObjectURL(blob)`, revoked when the viewer closes; a download button as fallback |
| Install card | listener timing | `beforeinstallprompt` captured in a module loaded by `main.tsx` before React renders |
| Install card | iOS detection | any iOS WebKit browser: iPhone or iPad user agent, or `navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1` (iPad Safari) |
| File download order | nearest trip first | sort by `trip.startDay` ascending among upcoming and ongoing trips |
| `offlineFiles.keepUntil` | cleanup date | `trip.endDay` + 7 days, recomputed on every sync |
| File list on phone | which attachments exist | the `attachments` arrays inside the synced bookings |
| Storage full (AC-19) | out of space | Dexie or IndexedDB `QuotaExceededError` on write |
| Install card | installed or not | `matchMedia('(display-mode: standalone)')` or `navigator.standalone` (iPhone) |
| Install card | which install path | captured `beforeinstallprompt` event present → native dialog; iPhone Safari user agent → guide; neither → card hidden |
| Install card | hidden for 30 days | `localStorage.installCardDismissedAt` |
| Sign out clear (AC-4, AC-5) | who is signed in | existing `fetchSession` (401), the explicit sign out action, and `pendingChanges.userId` compared with the newly signed in user |

**Key invariants**:
- `trips.rev` increases only after (or in the same update as) the write it stands for, never before.
- Every write that changes what a member sees bumps `rev`, whatever path it takes. Writes to the trip document itself (details, stage, day details, categories, reschedule, join, hand over, remove, leave, invite reset) put `$inc: { rev: 1 }` in that same update. Writes to items, bookings, attachments and contacts, including bulk ones outside `tripScope` (`unlinkContacts`, the cascade updates), call one `bumpRev(tripId)` helper after they succeed. `scripts/check-sync.ts` calls every write route and asserts each bumps `rev` exactly once.
- `/api/sync` reads `rev` before the records (see API surface).
- Waiting changes are only ever cleared by an explicit sign out, a different person signing in, success, drop (AC-10), discard, or the trip being gone.
- The service worker never caches `/api`; TanStack Query (saved in Dexie) is the only data cache (spec 0001). Ticket files live only in Dexie, never in the service worker cache.
- A sync never overwrites a trip with waiting changes (AC-16).
- Saved trip data is written before any file download starts, so running out of space can only cost files, never trip data.
- Only queries for `session`, `trips`, `trip`, `items`, `bookings`, `contacts` and the sync revisions are saved to Dexie. Place photo and place search queries are not.
- Saved cache has no time limit (`maxAge: Infinity`) and every saved query uses `gcTime: Infinity` and `refetchOnWindowFocus: false` (the sync refreshes them); correctness comes from sync, sign out clearing, and the version `buster`.
- The saved cache and queue are flushed immediately (not only on the throttle) on `visibilitychange` to hidden and on `pagehide`, so killing the app right after an edit does not lose it.
- Offline file Blobs are never shown to someone who is not a member: they are cleared on sign out, account switch, and when the trip is `gone`.

**Security model**:
- `POST /api/sync` requires a session and returns only trips where the caller is in `members`, with the same per caller projection as the existing read endpoints, so personal (`ownerId`) records stay private.
- `gone` reveals nothing beyond "you are not in this trip" for ids the caller already had.
- Offline, the phone trusts the last known person (AC-4). This means a lost unlocked phone shows saved trips and tickets until it reaches the server; that is accepted, since the session cookie already allows the same online.
- Queued changes replay with the current session cookie; the server checks membership and roles on every replay as it does today, so a removed member's queued changes are refused (403) rather than applied.
- No new secrets. The existing R2 CORS rule already allows `GET` from the app origin (spec 0007), which the background file download needs.

**Configuration required**:
- None new. Uses the existing R2 variables and CORS rule from spec 0007.

**Critical test scenarios**:
- Happy path: sign in, wait for sync, turn on airplane mode, kill and reopen the installed app, open a trip's itinerary, bookings (including a ticket file), contacts and Today view, edit an item, reconnect, and see the edit on a companion's phone after their next sync. Verifies **AC-3**, **AC-6**, **AC-7**, **AC-14**, **AC-17**.
- Concurrent edit: phone A offline changes an item's time; phone B online changes its notes; A reconnects; both fields hold the new values. Verifies **AC-9**.
- Deleted record: A offline edits an item, B deletes it, A reconnects; A sees the toast and the item stays deleted. Verifies **AC-10**.
- Rejection: A offline adds an item to a day, B shortens the trip so that day no longer exists, A reconnects; the change lands in "Didn't sync" with the reason, and discard removes it. Verifies **AC-11**, **AC-12**.
- No overwrite: A has a queued edit, a sync returns newer server data for that trip; A's screen keeps showing A's edit until the queue drains, then refreshes. Verifies **AC-16**.
- Revision: every write route bumps `rev` exactly once after success; a failed write does not bump it. Verifies **AC-13**.
- Auth/permission: A is removed from a trip while offline with changes waiting; on reconnect those changes are refused (403 or 404 trip), the sync lists the trip in `gone` once the queue settles, the trip, its files and its failed changes leave A's phone, and a toast says so. A sync call without a session gets 401; the phone clears saved data but keeps the queue, and it sends after A signs in again. Verifies **AC-4**, **AC-15**.
- Offline new trip: create a trip and three items with no signal, restart the app, reconnect; the trip is never removed as gone, and the items arrive after the trip. Verifies **AC-6**, **AC-7**, **AC-16**.
- App update with waiting changes: queue an edit offline, deploy a new version, accept the update prompt; the edit still sends. Verifies **AC-5**.
- Read order: a write and bump landing between the sync's trip read and record reads is picked up by the next sync. Verifies **AC-13**, **AC-14**.
- Storage full: simulate `QuotaExceededError` on a file write; trip data is intact and the file shows "Not saved offline". Verifies **AC-19**.
- Install: in Chrome the card triggers the native dialog; in iPhone Safari it shows the guide; after dismissing it stays hidden; inside the installed app it never shows. Verifies **AC-1**, **AC-2**.

## Build plan

Ordered Skateboard style: first the thinnest whole thing you can use on a plane (open offline and edit), then make it stay fresh, then tickets, then the install nudge.

**Milestone 1: Open offline**
1. [x] Bump `device-db` to version 2 with the `queryCache`, `pendingChanges`, `offlineFiles`, `fileStatus` and `failedChanges` tables. Add `VITE_APP_VERSION` from `package.json` via Vite `define`. Satisfies **AC-3**, **AC-5**.
2. [x] Add `@tanstack/react-query-persist-client` and a Dexie persister that saves queries to `queryCache` (with the `${userId}:${APP_VERSION}` buster) and mutations to `pendingChanges` (no buster, tagged with `userId`), throttled plus flushed on `visibilitychange` and `pagehide`. Use `maxAge: Infinity`, a `shouldDehydrateQuery` allowlist, `gcTime: Infinity` and `refetchOnWindowFocus: false` on saved keys. On a cache write `QuotaExceededError`, remove saved files (furthest trip first) and retry. Satisfies **AC-3**, **AC-19**. (Built; `refetchOnWindowFocus: false` lands with the sync in task 11, so screens still refresh until then.)
3. [x] Clearing: a 401 pauses the queue and clears `queryCache`, files and failed changes; explicit sign out (with a confirm showing the waiting count) or a different user clears all five. Satisfies **AC-4**, **AC-5**. (Built; pausing the queue on 401 lands with the replay rules in task 5.)

**Milestone 2: Edit offline**
4. [x] Change every mutation key to kind plus action, move `tripId` into the variables, register each once with `queryClient.setMutationDefaults` (mutation function, `onMutate` using `buildOptimistic<Kind>`, `describe`, retry rule), give each `scope: { id: 'trip:<tripId>' }`, and call `resumePausedMutations` after the saved queue loads. Add `buildOptimisticTrip`, `buildOptimisticItem`, `buildOptimisticBooking` and `buildOptimisticContact` in `shared/domain` reusing the server's rules, with unit tests that compare them to the server's output. Satisfies **AC-6**, **AC-7**.
5. [x] Classify replay errors in one place: network error stays queued (never counts as a try); 401 pauses; 404 per kind (delete succeeds, edit drops with toast, trip gone goes to AC-15); 403, 409, 422, and 5xx after 3 tries go to `failedChanges` along with later changes to the same record id. Never restore old `onMutate` snapshots on failure. Satisfies **AC-7**, **AC-10**, **AC-11**.
6. [x] Build the "Didn't sync" sheet (grouped list, reason, retry via `mutationCache.build`, discard) and the slim offline and sync status bar. Satisfies **AC-11**, **AC-12**.
7. [x] Disable the online only actions with "Needs a connection" while `onlineManager` reports offline. Satisfies **AC-8**.
8. [x] Test that a partial field patch from one person never clears another person's different field (the existing patch handlers already do this; add the regression test). Satisfies **AC-9**.

**Milestone 3: Stay in sync**
9. [x] Add `rev` to the trip schema, set it to 1 on create, add a backfill script for existing trips. Put `$inc: { rev: 1 }` into every update of the trip document, and add `bumpRev(tripId)` after every successful write to items, bookings, attachments and contacts, including `unlinkContacts` and the cascade updates. Satisfies **AC-13**.
10. [x] Add `POST /api/sync` reusing the existing list and view functions, reading each trip's `rev` before its records; write `scripts/check-sync.ts` that calls every write route and asserts one bump each. Satisfies **AC-13**, **AC-14**, **AC-15**.
11. [x] On the phone: add `hasWaitingChanges(tripId)` and the saved `['syncRevs']` query; run the sync on open, focus, reconnect, queue drained, and every 2 minutes while visible; leave pending trips out of `have`; apply results with `setQueryData`, skipping trips pending at start or apply; merge the trips list; remove `gone` trips with their files and failed changes. Turn off per screen refetching for all saved keys (including `items`, which today refetches on focus). Satisfies **AC-14**, **AC-15**, **AC-16**. (Built; also turns off route prefetch refetching with `staleTime: Infinity` on saved trip keys, and the "Syncing…" bar waits 300 ms so a quick background sync never flashes it.)

**Milestone 4: Tickets offline**
12. [x] After each sync, download missing files for ongoing trips and trips starting within 30 days (nearest first, one at a time): get the signed URL, fetch it straight away, and write only a complete Blob into `offlineFiles`, recording `fileStatus`; request `navigator.storage.persist()`; handle `QuotaExceededError` by skipping. Satisfies **AC-17**, **AC-19**. (Built; also checks `navigator.storage.estimate()` first, so a file that clearly won't fit is skipped without spending data on it every sync.)
13. [x] Build the in app file viewer (image or PDF from a Blob URL, revoked on close, download fallback), opening the saved copy first and the signed URL online otherwise; show the "Saved offline" and "Not saved offline" marks and "Not available offline". Satisfies **AC-17**, **AC-18**.
14. [x] Clean up files past `keepUntil`, recompute `keepUntil` from trip dates on every sync, and remove files whose attachment is gone. Satisfies **AC-20**.

**Milestone 5: Install**
15. [x] Capture `beforeinstallprompt` in a module loaded before React renders, detect installed mode and any iOS browser (including iPad Safari), and build the install card on the trips home (30 day dismissal) and the "Install app" entry in the account menu (ignores the dismissal). Satisfies **AC-1**, **AC-2**. (Built: the card sits below the trip carousel; the iPhone guide is a sheet shared by the card and the menu entry.)
16. Test the installed app on an Android phone and an iPhone end to end (the happy path scenario above). Satisfies **AC-1**, **AC-3**.

## Consequences

**Positive**:
- The app is genuinely usable on the road with no signal, which is the core promise of the live trip phase.
- One sync call replaces many per trip requests, so opening the app is faster and uses less data as trips grow.
- No new server infrastructure, no new collections, no new secrets; one new dependency in a library family the app already uses.

**Negative / tradeoffs**:
- Saving all trips means a sign in on a new phone downloads every trip you are in. With the current limits this is small, but it grows with history.
- Last write wins per field can silently overwrite a companion's change to the same field. There is no conflict screen.
- Changes are not live: a companion's edit shows up within about 2 minutes while the app is open, not instantly.
- Record writes now do a second small write (the `rev` bump), and any future write path that forgets it causes stale phones. The check script guards this, but only for routes it knows about.
- The whole saved cache is one row, so every save serialises all trips again. Fine at today's limits; split into one row per query key if saving gets slow.
- Every mutation key changes shape, which touches every data hook in `src/lib`.
- Ticket files for trips more than 30 days away are not on the phone until the trip gets close.
- Trusting the last known person offline means a lost phone shows saved trips and tickets until it reaches the server.
- iPhone may still clear data for a site that is not installed and unused for 7 days; the install card reduces, but cannot remove, that risk.

**Neutral**:
- `device-db` moves to version 2; existing covers and settings are untouched.
- Existing trips need a one time `rev` backfill.
- The 30 second `staleTime` stays for screens; the sync becomes the main way data refreshes.

## Follow-up

- [ ] Run the `rev` backfill on the production database when Milestone 3 ships.
- [ ] Spec 0001 follow-up "Test Google sign in inside the installed PWA on an iPhone" is still open; do it during task 16.
- [ ] Agent skills and MCP servers for TanStack were declined in spec 0001; not offered again for the persist client.
- [ ] Deferred ideas: offline file uploads (held on the phone, sent later), a storage screen listing saved files with sizes, a conflict screen for same field edits, live updates (push or a socket) instead of the 2 minute sync.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
