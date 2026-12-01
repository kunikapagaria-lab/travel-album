# Verify: Trip home redesign · spec 0008 · updated 2026-12-01
_Steps derived from spec 0008 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before you start: set `UNSPLASH_ACCESS_KEY` in `.env` and restart `pnpm dev`, or the photo steps only show gradients. Check at 390px, 1024px and 1440px.

## UI / manual

*Opening screen*
- [ ] Signed in, open `/` → full screen photo, italic "Trip Album" top left, "+ New trip" pill and your avatar top right, serif headline, cream "See all trips" → AC-1
- [ ] Tap "See all trips" → `/trips` → AC-1
- [ ] With a live trip, headline reads "Day N in <name>"; with only an upcoming one, "<name> in N days" ("tomorrow" at 1 day); with none ahead, "Where to next?" → AC-2
- [ ] Bottom right lists live, then upcoming by start, then past; with 6+ trips, "+N more" opens `/trips/all`; a name opens that trip → AC-3
- [ ] With no trips: no list, pill reads "Plan a trip" and opens `/trips/new` → AC-3
- [ ] Signed out, open `/` → scenery photo with its NEOM credit, "Sign in" top right, cream "Get started" opens sign up, no trip list → AC-4
- [ ] Open `/welcome?redirect=/trips` → lands on `/?redirect=/trips`; sign in → lands on `/trips` → AC-4
- [ ] Signed out, open `/trips` → lands on `/` with `redirect=/trips`; sign out from the menu → lands on `/` → AC-4
- [ ] Account menu → "Choose a photo" under Opening background → pick a large photo → it shows at once on `/`; DevTools Network shows no request carrying it → AC-5
- [ ] "Use the default" → back to the trip photo or scenery → AC-5

*Carousel and grid*
- [ ] `/trips` shows tall photo cards oldest on the left, opening centred on the live trip, else the next upcoming, else the latest past; each card shows badge, name, dates, avatars; the row ends with "New trip" → AC-6
- [ ] Phone: swipe moves with momentum and snaps. Laptop: trackpad, mouse wheel (one card per notch), mouse drag (no trip opens after a drag), arrow buttons, Left and Right keys → AC-7
- [ ] Focused card is full size, neighbours smaller and dimmed → AC-7
- [ ] `/trips/all`: grid with "New trip" first, then live, upcoming soonest first, past latest first; columns grow with the window → AC-8
- [ ] With no trips, both pages show "No trips yet" with "Plan a trip"; throttle the network to see skeletons; go offline with an empty cache to see the error with Retry → AC-9
- [ ] In Chrome, opening a trip from a card, a tile or the opening screen grows its cover into the header; in Firefox or with reduced motion it just changes page → AC-10

*Covers*
- [ ] Trip > More > Cover > "Choose a place photo" → stack of photos for the trip's places → "Use this photo" → the header shows it with a credit; a second member sees the same photo → AC-11, AC-13
- [ ] "Use my own photo" → only you see it (open as the second member: still the place photo); the invite link `/join/<token>` signed out shows the place photo, never yours → AC-11
- [ ] A photo shows its placeholder colour first, then fades in (slow 3G in DevTools) → AC-11
- [ ] Credit line shows on the opening screen, wheel background, destination step, trip header, invite preview; never on cards, tiles or chips → AC-12
- [ ] "Remove place photo" → back to the gradient for everyone; the gradient picker in Trip details reads "Colour when there's no photo" → AC-13
- [ ] Kerala and Himachal still show their gradients until someone picks a photo → AC-14

*New trip*
- [ ] "+ New trip" → `/trips/new`: semicircle of countries centred on India; the centred name is large, others shrink and fade; swipe, mouse wheel, Up and Down keys move it; typing "f" opens search with "f" → AC-15
- [ ] With earlier trips, a "Recent" row shows their places; tapping one adds it → AC-15
- [ ] Tap India (or Enter) → its states on a smaller wheel, breadcrumb "World › India"; "World" goes back, centred on India; "Add India" and "Add Kerala" both work → AC-16
- [ ] Search "reunion" finds "Réunion"; "kerala" lists "Kerala · India"; "zzzz" shows "No place called “zzzz”" → AC-17
- [ ] Rest on a name ~0.3s → the background crossfades to its photo; spinning quickly past names makes no `/api/place-photos` calls (Network tab) → AC-18
- [ ] Added places show as photo chips in order with remove buttons; adding one twice does nothing; "Next" is off until one is added → AC-19
- [ ] Destination step: the first place huge in serif with "+N"; up to 8 photos from the places in turn; swipe, arrows, keys; "Use this photo", "Skip", "Use my own photo"; offline shows "Photos need a connection" and you can continue → AC-20
- [ ] Details on the glass panel: name prefilled "Kerala", dates, currency (INR default) → "Create trip" opens the trip with the chosen photo growing into the header → AC-21
- [ ] Browser Back moves wheel ← photo ← details keeping your picks; reload on `?step=details` starts over at the wheel; offline, Create is disabled with "You're offline. Connect to save." → AC-22

*Failure, offline, access*
- [ ] Remove `UNSPLASH_ACCESS_KEY`, restart: every screen shows gradients, and creating and editing trips still work → AC-23
- [ ] Open the built app (`pnpm build && pnpm preview`), visit a trip, go offline: the wheel turns and searches, a country you opened before still shows its states, seen photos still load → AC-24
- [ ] In a private window, "Use my own photo" either works or toasts "Couldn't save the photo on this device"; nothing else changes → AC-25
- [ ] Keyboard only: Tab to the wheel (a listbox, the centred name announced), the carousel (a list of links), every control has a visible focus ring; turn on reduced motion: no scaling, crossfade or grow → AC-26
- [ ] Trip page header shows the photo and credit; Today, Plan, Tickets, More unchanged → AC-27

## Commands
- [ ] `pnpm check:place-photos` → "All 11 place photo checks passed." → AC-11, AC-13, AC-14, AC-18, AC-21, AC-23
- [ ] `pnpm check:trips` → "All 14 trip route checks passed." (invite preview fields now include `coverPhoto`) → AC-11
- [ ] `pnpm test` → 153 passed, including `tests/trip-home.test.ts` → AC-2, AC-3, AC-6, AC-8, AC-15
- [ ] `pnpm build` → `dist/sw.js` precaches `scenery/opening.webp`, `places/countries.json`, `places/search.json` and registers `unsplash-images` and `place-states` → AC-24

## Value sourcing (one step per source)
- [ ] Opening background comes from this device only: set it on one browser, open the app in another → not there → AC-5
- [ ] Next trip: with a live and an upcoming trip, the live one sets headline and background → AC-1, AC-2
- [ ] Day N and "in N days" use India time: set the laptop clock to 23:30 in UTC on the day before a trip starts (05:00 IST on start day) → "Day 1 in …" → AC-2
- [ ] "+N more" = trips − 5: with 7 trips → "+2 more" → AC-3
- [ ] Carousel order and focus come from start days and stage: change a trip's dates to make it live → it becomes the focused card → AC-6
- [ ] Cover resolution order: device photo › place photo › gradient, checked by adding then removing each → AC-11
- [ ] Image URL width follows the element: inspect a card `img`'s chosen `currentSrc` at 390px and 1440px → different `w=` values, never above 2400 → AC-11
- [ ] Credit name and links come from the stored photo, with `utm_source=trip_album` → AC-12
- [ ] Wheel data comes from `public/places/*.json`; starting country is India (`HOME_COUNTRY`) → AC-15, AC-16
- [ ] Recent row comes from your trips' destinations, newest trip first → AC-15
- [ ] Wheel background is the place's first cached photo; one Unsplash search per place per 30 days (second visit to the same place: no new upstream call in API logs) → AC-18
- [ ] Stack interleaves places (photo 1 from place A, photo 2 from place B, …) → AC-20
- [ ] Prefilled name is the first place before its comma ("Kerala, India" → "Kerala") → AC-21
- [ ] The stored cover photo is built by the server: in DevTools, replay the POST with a `photoId` that doesn't exist → trip created with `coverPhoto: null` and the toast → AC-21, AC-23

## Acceptance criteria coverage
- AC-1 to AC-5: opening screen steps · AC-6 to AC-10: carousel and grid steps · AC-11 to AC-14: cover steps and `check:place-photos` · AC-15 to AC-22: new trip steps and `tests/trip-home.test.ts` · AC-23 to AC-27: failure, offline and access steps, `check:place-photos`, `pnpm build`
