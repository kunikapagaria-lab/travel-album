# Verify: Install and offline use · spec 0011 · updated 2026-12-01
_Steps derived from spec 0011 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Milestone 1: Open offline

### UI / manual
- [ ] Sign in, open a trip's Plan, Bookings and Contacts tabs, then in DevTools set Network to Offline and reload → the trips list and that trip's tabs show their data, no error screen → AC-3
- [ ] DevTools > Application > IndexedDB > `trip-album-device` → tables `queryCache`, `pendingChanges`, `offlineFiles`, `fileStatus`, `failedChanges` exist (version 2), and `deviceCovers` still holds your photos → AC-3
- [ ] `queryCache` row `app` has `buster` equal to `<your user id>:<version>+<build>` and only `session`, `trips`, `trip`, `items`, `bookings`, `contacts` queries (no `place-photos`, no `places`) → AC-3
- [ ] Close the tab within a second of an edit (or switch tabs) and reopen → the edit's result is in `queryCache` (flushed on hide) → AC-3
- [ ] Build and deploy a new version (or run `pnpm build && pnpm preview` twice), reload → the old `queryCache` row is not used (buster changes), `pendingChanges` row is untouched → AC-5
- [ ] Sign out from the account menu → `queryCache`, `pendingChanges`, `offlineFiles`, `fileStatus`, `failedChanges` are empty; your photos in `deviceCovers` remain → AC-5
- [ ] With waiting changes present (after milestone 2), open Sign out → the dialog says how many changes will be lost → AC-5
- [ ] Clear the session cookie in DevTools and reload while online → you land on the opening screen; `queryCache`, files and failed changes are cleared; the `pendingChanges` row is kept → AC-4
- [ ] Sign in as a different person on the same browser → any `pendingChanges` row from the first person is deleted → AC-4

### Commands
- [ ] `pnpm typecheck` → passes → AC-3
- [ ] `pnpm build` → passes, `dist/sw.js` generated → AC-3

### Value sourcing checks
- [ ] Buster source: change the signed in user and confirm the saved cache from user A is never shown to user B (buster includes the user id) → AC-5
- [ ] Waiting count source: the sign out dialog count equals the pending mutations in TanStack DevTools → AC-5

## Acceptance-criteria coverage (so far)
- AC-3: steps 1 to 4 · AC-4: steps 8, 9 · AC-5: steps 5 to 7 · AC-19: cache write retry after freeing files (exercise once milestone 4 saves files)
