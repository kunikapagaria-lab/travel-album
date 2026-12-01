# Verify: Trips & companions · spec 0005 · updated 2026-12-01
_Steps derived from spec 0005 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

You need two accounts (call them Asha and Ravi), ideally in two browsers (or one normal and one private window). Run `pnpm dev` and open http://localhost:5173.

## UI / manual

### Home and creating a trip
- [ ] As a new account with no trips, open `/` → an empty state "No trips yet" with a "New trip" button, no stage groups → AC-1
- [ ] Tap "New trip" at 390px wide → a bottom sheet; at 1024px → a centered dialog. The cover starts on a preset (open it a few times: the starting cover varies) → AC-2
- [ ] Save with an empty name → "Give the trip a name" under the field, nothing created → AC-2
- [ ] Pick an end day before the start (type it, since the picker blocks it) → "The end day must be on or after the start day" → AC-2
- [ ] Pick dates 61 days apart → "A trip can be at most 60 days"; 60 days apart saves → AC-2
- [ ] Add places with Enter, a comma, and the Add button; remove one with its x; type a place and save without pressing Add → the typed place is kept → AC-2
- [ ] Create "Kerala with friends", 20 to 25 Dec, two places → the trip page opens; back on home it sits under "Upcoming" with the cover, name, "Sun 20 Dec to Fri 25 Dec", the places and one avatar → AC-1, AC-2
- [ ] Create a trip with past dates and one that covers today → home shows "Happening now" (big cards, a "Day N of M" chip), "Upcoming" (soonest first), "Past" (latest start first, smaller cards) → AC-1
- [ ] In DevTools, throttle to Slow 3G, double tap "Create trip" → one trip appears, not two → AC-3

### The trip page
- [ ] Open a trip → cover header with name, date range, places, avatars, a back button to home, and the pill bar Today, Plan, Tickets, More → AC-4
- [ ] Today shows "Starts in N days" for a future trip, "Day N of M" for a current one, "Ended 4 Mar" for a past one, the members, and an Invite button → AC-4
- [ ] Plan and Tickets show "Coming soon" → AC-4
- [ ] More shows Trip details, Invite people, Members, and the leave or delete actions → AC-4

### Invite and join
- [ ] Asha: Invite → the link shows; "Copy link" toasts "Link copied"; on a phone, "Share" opens the share sheet with "Join our trip Kerala with friends on Trip Album" → AC-7
- [ ] Ravi, signed out: open the link → cover, trip name, date range and "1 person going"; no member names, no places; "Sign up to join" and "Sign in" → AC-8
- [ ] Ravi: tap "Sign up to join", create the account → you land back on the same invite, now with "Join trip" → AC-8
- [ ] Ravi: tap "Join trip" → the trip opens; both Asha (after a refresh) and Ravi see two members; Ravi is Editor → AC-9
- [ ] Ravi: open the invite link again → it goes straight into the trip → AC-9
- [ ] Open `/join/nonsense` → "This invite link doesn't work anymore. Ask for a new one." → AC-8

### Editing
- [ ] Ravi (editor): More > Trip details, rename the trip → saved, toast "Trip updated"; Asha sees the new name after a refresh → AC-5
- [ ] At the same time, Asha changes only the cover and Ravi only the name → after both save and refresh, both changes are kept → AC-5
- [ ] Change the end day by a few days on a trip with no planned items → saves without asking → AC-6
- [ ] (Once #7 adds items; or insert one with `pnpm check:trips` style data) Move the start day on a trip with a scheduled item → "Move planned items too?" with "Shift everything with the new start" and "Keep items on their dates" → AC-6

### Members, leave and delete
- [ ] Asha (owner): More > Members lists each member with avatar, name, email and Owner or Editor → AC-10
- [ ] Ravi (editor): no actions menu on members, no "Reset link", no "Delete trip"; "Leave trip" is there → AC-7, AC-10, AC-11
- [ ] Asha: menu on Ravi > "Make owner" > confirm → Ravi is Owner, Asha is Editor; then Ravi makes Asha owner again → AC-10
- [ ] Asha (owner with others): More shows "Hand over ownership to leave" and "Delete trip", no "Leave trip" → AC-11
- [ ] Asha: Invite > "Reset link" > confirm → the old link shows the "doesn't work anymore" message; the new one works → AC-7
- [ ] Asha: menu on Ravi > "Remove from trip" > confirm → Ravi disappears from Members; Ravi's open trip page shows "You're not in this trip" with "Go to my trips" after a refresh; the old invite link no longer works → AC-10, AC-13
- [ ] Ravi joins again with the new link, then More > "Leave trip" > confirm → lands on home, the trip is gone from the list → AC-11
- [ ] Asha alone in a trip: More shows only "Delete trip" in that section → AC-11
- [ ] Asha: "Delete trip" → the red button stays disabled until the name is typed; "  KERALA with friends " (end spaces, other case) enables it; delete → home with "Trip deleted" → AC-12
- [ ] Ravi, with that trip's page open from before: refresh → "This trip doesn't exist anymore" → AC-13

### Offline
- [ ] Open a trip, then DevTools > Network > Offline → the trip stays readable; New trip, Save changes, Copy stays usable, but every save (create, edit, reset link, join, remove, make owner, leave, delete) is disabled with "You're offline. Connect to save." → AC-14

### Both themes and widths
- [ ] Check home, the trip page, the create sheet and the join page in light and dark, at 390px, 1024px and 1440px: no horizontal scroll, nothing narrower than a 44px tap target → design.md

## Value sourcing (one step per source)
- [x] Trips list, which trips: a third account that never joined sees none of Asha's trips → `listMyTrips(user.id)`
- [ ] Trips list, stage group: set your computer clock (or test at) 23:00 on 19 Dec in India for a trip starting 20 Dec → still "Upcoming"; at 00:30 India time on 20 Dec → "Happening now" (India time, not your computer's zone) → `tripStage`
- [ ] Member avatars: a trip with 6 members shows 4 initials plus "+2" → first 4 of `members`, `memberCount`
- [ ] Date range text: a trip 30 Dec 2026 to 2 Jan 2027 reads "Wed 30 Dec 2026 to Sat 2 Jan 2027"; one inside this year has no year → `formatDayRange`
- [ ] Create, trip ID: in DevTools, the POST body carries an `id` made on the device; resending the same body returns the same trip → UUIDv7 on device
- [ ] Create, starting cover: open New trip several times → the starting cover changes → random `COVER_PRESETS`
- [x] Create, owner, categories, currency, invite: the new trip's GET response has `myRole: "owner"`, 4 categories, `currency: "INR"`, a 43 character `inviteToken` → server defaults
- [ ] Edit, fields sent: change only the cover → the PATCH body holds only `cover` → form diff against `TripView`
- [x] Edit dates, ask or not: no items → no question; with a scheduled item moved by the change → the question shows with the right count → server 409 `fields.affected`
- [x] Edit dates, what happens to items: "Shift" moves an item on day 5 to day 5 of the new dates; "Keep" leaves it on its date or makes it Not scheduled → `rescheduleForNewDates`
- [ ] Today status: a trip starting tomorrow (India time) reads "Starts in 1 day"; the last day reads "Day M of M" → `todayIst`, `daysBetween`
- [ ] Invite link: the copied link starts with the site you're on (localhost locally, the real domain when deployed) → `window.location.origin`
- [ ] Share text: exactly "Join our trip <name> on Trip Album" → fixed text
- [ ] Share or copy: desktop Chrome without the share API shows only "Copy link"; a phone shows "Share" too → `navigator.share`
- [x] Join preview fields: the `/api/invites/<token>` response holds only name, startDay, endDay, cover, memberCount, full, memberTripId → `getInvitePreview`
- [x] Join preview, already a member: signed in as a member, `memberTripId` is the trip id; signed out or as a stranger it is null → session user in `members`
- [ ] Members: name, email, image come from each account (a Google account shows its photo) → `memberProfiles`
- [ ] Which actions show: switching roles with Make owner swaps who sees the owner actions, without a reload → `myRole`
- [ ] Delete, the name to type: matches ignoring end spaces and case → `trip.name`, trimmed, case insensitive
- [ ] Lost access message: removed → "You're not in this trip"; deleted → "This trip doesn't exist anymore" → API 403 vs 404
- [ ] Offline: toggling the network on and off enables and disables saves live → `useOnline()`

## Commands
- [x] `pnpm typecheck` → no errors → all
- [x] `pnpm test` → 85 tests pass, including `tests/trips.test.ts` → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-12
- [x] `pnpm check:trips` → "All 14 trip route checks passed" (throwaway database, dropped after) → AC-1, AC-2, AC-3, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-15
- [x] `pnpm check:db` → "All 9 database checks passed" (spec 0002, still green after this feature's changes) → AC-9, AC-10
- [ ] `curl -i localhost:5173/api/trips` (signed out) → 401; `curl -i localhost:5173/api/invites/abc` → 404, never 401 → AC-8, AC-15

## Acceptance-criteria coverage
- AC-1: home steps, value sourcing (which trips, stage, avatars, date range), `check:trips`, unit tests
- AC-2: create steps, value sourcing (ID, cover, defaults), `check:trips`, unit tests
- AC-3: double tap create, value sourcing (trip ID), `check:trips`
- AC-4: trip page steps, Today status value sourcing, unit tests
- AC-5: editing steps, fields sent, `check:trips`, unit tests
- AC-6: date change steps, ask or not and item handling, `check:trips`, unit tests
- AC-7: invite and reset steps, link, share text, share or copy, `check:trips`
- AC-8: signed out join, bad link, preview fields, curl, `check:trips`
- AC-9: join steps, already a member, `check:trips` (race to 20)
- AC-10: members steps, make owner, remove, `check:trips`
- AC-11: leave and hand over steps, `check:trips`
- AC-12: delete step, name to type, `check:trips`, unit tests
- AC-13: removed and deleted trip pages, lost access message
- AC-14: offline step, `useOnline()`
- AC-15: editor sees no owner actions (screen), `check:trips` permission matrix, curl
