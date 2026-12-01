# 0008. Trip home redesign: opening screen, place photo covers, trips carousel, destination wheel

**Date**: 2026-12-01
**Status**: Accepted

## Summary

The app gets one continuous photo look. It opens on a full screen opening screen, your trips scroll sideways as tall photo cards, and a new trip starts by turning a wheel of countries and states. Each trip's cover becomes a real photo of its place, found on Unsplash (a free photo library) through our own server, which caches results so we stay within its free limits. Your own photos (a personal trip cover, your opening background) stay only on your device, so the rule that personal photos are never uploaded still holds, and the old gradients remain as the fallback whenever there is no photo.

## Rationale

Reasoning, context and the options compared: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a traveller, I want the app to open on a beautiful screen that tells me where I'm going next, so it feels like my trip and not a form.
- As a traveller, I want to flick through my trips as big photo cards, so finding one feels like browsing an album.
- As a trip planner, I want to pick where I'm going by turning a wheel of places and see the place as I go, so starting a trip is quick and inspiring.
- As a member, I want each trip to show a real photo of its place, chosen once for the whole group, so every companion sees the same trip.
- As a person, I want to use my own photo for a trip or the opening screen without it ever leaving my phone.

**Acceptance criteria**:

*Opening screen*
- **AC-1**: Signed in, `/` shows a full screen background, the italic serif wordmark top left, and top right a "+ New trip" pill plus your avatar (the existing account menu). On the left sit a big serif headline and a cream pill "See all trips" that opens `/trips`. The background is, in order: your own opening background on this device, else the cover photo of your live trip, else of your next upcoming trip, else the bundled scenery photo.
- **AC-2**: The headline follows your next trip: a live trip shows "Day N in <trip name>" (N is the day number, India time); else the soonest upcoming trip shows "<trip name> in N days" ("<trip name> tomorrow" for 1 day); else "Where to next?".
- **AC-3**: Bottom right lists up to 5 trip names: the live trip first, then upcoming trips by start day, then past trips latest first. If you have more than 5 trips, a "+N more" link under the list opens `/trips/all`. Tapping a name opens that trip. With no trips, the list is hidden and the cream pill reads "Plan a trip" and opens `/trips/new`.
- **AC-4**: Signed out, `/` shows the same screen over the bundled scenery: the fixed headline from today's welcome screen, "Sign in" top right, a cream pill "Get started" that opens sign up, and no trip list. `/welcome` redirects to `/` (keeping its `redirect` search). Signed out visits to any guarded page land on `/` with `redirect` set, and signing out lands on `/`.
- **AC-5**: The account menu has "Opening background" with "Choose a photo" and, once set, "Use the default". A chosen photo is resized on the device (longest side 2560 px, JPEG quality 0.85), kept only on this device for this account, and shown at once. It is never sent to the server.

*Trips carousel and grid*
- **AC-6**: `/trips` shows every trip you belong to as tall photo cards in one sideways row, ordered by start day (oldest left). It opens centred on the live trip, else the next upcoming, else the latest past trip. Each card shows the cover, name, date range, a stage badge ("Live", "In 10 days", "Ended 4 Mar"), and up to 4 member avatars plus "+N". The header has "See all" (opens `/trips/all`) and "+ New trip"; the row ends with a "New trip" card.
- **AC-7**: The row moves with momentum and snaps to a card: by swipe on a phone; by trackpad, mouse wheel (vertical turns sideways), mouse drag, and left and right arrow buttons on a laptop (768 px and up); and by Left and Right keys when focused. The card in focus is full size and its neighbours are slightly smaller and dimmed.
- **AC-8**: `/trips/all` shows every trip as a grid of photo tiles: live first, then upcoming soonest first, then past latest first. Columns grow with the window, and the first tile is "New trip". Tapping a tile opens the trip.
- **AC-9**: With no trips, `/trips` and `/trips/all` show the empty state "No trips yet" with a "Plan a trip" button. Loading shows skeleton cards; a failed load shows the error state with Retry.
- **AC-10**: Opening a trip from a card, a tile, or an opening screen name grows that cover smoothly into the trip page header, and the chosen photo grows into the header after Create trip. Where the browser lacks view transitions, or reduced motion is on, the page simply changes.

*Covers*
- **AC-11**: Everywhere a cover shows on signed in screens, it resolves in this order: your own photo for that trip on this device, else the trip's place photo, else its gradient preset. Public screens (the invite preview, and later the shared itinerary) use the place photo, else the gradient, and never a device photo. A photo first shows its placeholder colour, then fades in, sized to the element (width times device pixel ratio, at most 2400 px).
- **AC-12**: A credit "Photo by <name> on Unsplash", linking to the photographer and to Unsplash, shows small in a bottom corner on full photo views: the opening screen, the wheel background, the destination screen, the trip page header, and the invite preview. Cards, tiles and chips show no credit. The bundled scenery shows its own credit.
- **AC-13**: Trip details has a Cover section with: "Choose a place photo" (opens the photo stack for the trip's places), "Use my own photo" (this device only, just for you), "Remove my photo" (when set), "Remove place photo" (when set; back to the gradient), and the existing gradient picker labelled "Colour when there's no photo". Picking a place photo saves it for the whole group, and any member may change it.
- **AC-14**: The two existing trips keep their gradients until someone chooses a place photo; nothing changes automatically.

*New trip: wheel, destination, details*
- **AC-15**: "+ New trip" opens `/trips/new` on the wheel step: a semicircle of country names on the left, opening centred on India. The centred name is large, serif and highlighted; the others get smaller and fade with distance along the arc. It turns by swipe, mouse wheel or trackpad, snaps to a name, and Up and Down keys move one name. Typing a letter jumps into search. A "Recent" row above shows up to 8 distinct places from your trips' destinations (newest trip first); tapping one adds it.
- **AC-16**: Tapping the centred country (or Enter) turns the wheel into a smaller semicircle of that country's states, and a breadcrumb "World › India" appears above it; tapping "World" goes back. A pill "Add <place>" adds the centred country or state. A country with no states in the data offers only "Add".
- **AC-17**: Search, top right and always available, matches countries and states by name (accents and case ignored) and lists results as "Kerala · India"; picking one adds it. No match shows "No place called “<text>”". Places outside the data are added later as text in Trip details.
- **AC-18**: When the wheel rests on a name for 300 ms, the background crossfades to that place's top photo. The gradient shows while loading or when there is no photo. Turning past names without resting fetches nothing.
- **AC-19**: Added places appear as a row of photo chips (small photo plus name) in the order added, which is the route. Each chip has a remove button. At most 20 places; adding a place already in the row does nothing. "Next" is enabled once there is at least one place. A state is stored as "<state>, <country>"; a country as "<country>".
- **AC-20**: The destination step shows the first place's name huge in serif (with "+N" for more places) and a stack of up to 8 photos, taken in turn from each place, first place first. You flick through by swipe, arrows or keys, then pick "Use this photo", or "Use my own photo" (this device only). Skipping uses the first place's top photo. With no photos (offline, none found, or the photo service unavailable), the gradient shows with "Photos need a connection" or "No photos found", and you can still continue.
- **AC-21**: The details step sits on a glassy panel over the chosen photo: Name (prefilled from the first place's name, without the country), Start and End day (today's rules: end on or after start, at most 60 days), Currency (default INR), and a cream "Create trip" pill. Creating saves the trip with its places, the place photo, a random gradient preset as the fallback, and your own photo on this device if you chose one, then opens the trip (AC-10).
- **AC-22**: The step lives in the URL (`?step=wheel|photo|details`), so Back moves one step back and keeps what you chose. Leaving the flow discards it. Offline, "Create trip" is blocked with "You're offline. Connect to save.", as today.

*Failure, offline, access*
- **AC-23**: With no Unsplash key, or with Unsplash failing or rate limited, the photo endpoint answers with no photos (a stale cached answer is served when one exists), every screen falls back to gradients, and creating and editing trips still work.
- **AC-24**: Offline, the wheel still works (the country list and search index are cached with the app; a country's states file is cached once opened), and every Unsplash photo already seen loads from the cache.
- **AC-25**: If the device can't store a personal photo (storage full, private window), a toast says "Couldn't save the photo on this device" and nothing else changes. If the browser later clears it, the cover falls back to the place photo or gradient.
- **AC-26**: The wheel is a real list for screen readers (a listbox; the centred name is the active option), and the carousel is a list of links. Every control has a 44 px target and a visible focus ring. Text over photos sits on a dark scrim strong enough for 4.5:1 contrast on any photo. With reduced motion, there is no scaling, crossfade or grow, and snapping is instant.
- **AC-27**: The trip page header (`/trips/<id>`) shows the resolved cover photo with its credit. Today, Plan, Tickets and More are otherwise unchanged.

## Decision

**Chosen option**: Option 2: Place photos from Unsplash through a cached server proxy, personal photos kept only on the device, gradients kept as the fallback.

Add an optional `coverPhoto` to trips that the server fills from its own cached Unsplash search (the client only ever names a photo id), keep personal covers and the opening background in IndexedDB through Dexie, and rebuild home as an opening screen, a native scroll snap carousel, a grid, and a `/trips/new` flow led by a custom scroll snap wheel over bundled country and state files.

### Decisions made in this spec (pick, why, runner up)

- **Server proxy for every Unsplash call.** `server/photos/unsplash.ts` behind a small interface (`searchPhotos`, `getPhoto`, `trackDownload`), injected like `server/storage/index.ts` so checks run with a fake. Why: the key stays on the server, searches never carry the person's IP to Unsplash, and one cache serves everyone. Runner up: call Unsplash from the browser with a public key, simpler but leaks the key and skips the cache.
- **Lazy configuration.** `UNSPLASH_ACCESS_KEY` is optional in `server/env.ts`; without it the endpoint answers `{ status: 'unavailable', photos: [] }`. Why: the app keeps working on a machine with no key, the same pattern as R2 in spec 0007. Runner up: required at startup, which breaks the whole API without it.
- **The client names a photo, the server fills it.** Create and patch take `coverPhoto: { place, photoId }`; the server looks the photo up in the `placePhotos` cache entry for that place, or fetches it with `getPhoto(photoId)` when the cache expired, and stores its own copy. Why: the client can never plant an arbitrary image URL or fake a credit on a public page. Runner up: trust the full object from the client, checked by a URL prefix, which is weaker.
- **Fail soft on create.** If the photo can't be resolved, the trip is created with `coverPhoto: null` and the response says so; the app toasts "Couldn't keep that photo". Why: a photo problem must never lose a trip someone just typed in. Runner up: 400, which blocks creation.
- **Download tracking.** When a `coverPhoto` is saved, the server calls the photo's `download_location` once, in the background (`waitUntil` from `@vercel/functions`), ignoring failures. Why: Unsplash's rules ask for it on use, and it must not slow the save.
- **Search query.** The query is the place name with the comma dropped ("Kerala India"), `per_page=10`, `content_filter=high`, default relevance, no orientation filter. Images are cropped per element with imgix parameters on `urls.raw` (`w`, `h` or `ar`, `fit=crop`, `crop=entropy`, `auto=format`, `q=75`). Why: one search per place serves tall cards, wide headers and full screens alike. Runner up: separate portrait and landscape searches, twice the calls.
- **Cache key.** `placeKey(name)` = NFKC normalised, lower cased, trimmed, inner spaces collapsed. Writes are upserts, so two people searching the same place at once write one entry.
- **Stale on error.** The TTL index removes entries after 30 days. On an Unsplash error the route serves any existing entry, however old, before giving up. Because the TTL deletes entries, a failed refresh after expiry yields no photos, which is acceptable (gradients).
- **Wheel built as a scroll snap list.** A vertically scrolling list with `scroll-snap-type: y mandatory`, visually hidden scrollbar; each name's arc offset, scale and opacity come from its distance to the centre, computed in one `requestAnimationFrame` per scroll event and applied as CSS transforms. The centred index comes from the scroll position, never from pointer maths. Why: native momentum and wheel or trackpad support for free, and it stays a real list for assistive tech.
- **Carousel built on native scroll snap.** `scroll-snap-type: x mandatory`, `scroll-snap-align: center`; focus scale from an `IntersectionObserver` with thresholds; mouse drag via pointer events that set `scrollLeft` (disabled for touch); a vertical wheel turns sideways only while the row is hovered and not at an end. Why: native feel on iPhone and trackpads, no new library. Runner up: Embla Carousel.
- **Grow transitions with the View Transitions API.** Each cover gets `view-transition-name: cover-<tripId>`; navigations from the carousel, grid, opening screen and create use the router's view transition option. Unsupported browsers just navigate. Why: no animation library; the browser does the morph.
- **Place data files.** `scripts/build-places.ts` reads a pinned download of the countries states cities dataset (ODbL licence) and writes `public/places/countries.json` (`{ code, name, hasStates }[]`), `public/places/states/<CC>.json` (`{ code, name }[]`), and `public/places/search.json` (`[name, countryCode, stateCode | null][]`). The outputs are committed; the script is rerun only to refresh. `countries.json` and `search.json` are precached by the service worker; state files are cached at runtime. A small credit "Place data: countries states cities database, ODbL" sits in the search panel footer.
- **Recent places** come from the trips list already in the TanStack Query cache, so they need no new endpoint.
- **Device storage.** Dexie (already chosen in spec 0001) in `src/lib/device-db.ts`, database `trip-album-device`, tables keyed by account, so a second account on the same phone never sees another's photos. `navigator.storage.persist()` is requested the first time a personal photo is saved.
- **Bundled scenery.** `/develop` picks one Unsplash landscape photo, saves it as `public/scenery/opening.webp` (about 2400 px wide, at most 400 KB), and records its credit in `src/lib/scenery.ts`. Swap both to change it. It is precached so the signed out screen works offline.
- **Offline photo cache.** One Workbox `runtimeCaching` rule for `https://images.unsplash.com/`: CacheFirst, cache name `unsplash-images`, at most 200 entries, 60 days, opaque responses allowed. Why: trips you've opened keep their photo with no signal, and #11 builds on it. Runner up: wait for #11.
- **Routes.** The opening screen moves out of the guard to `src/routes/index.tsx` (it reads the session and renders the signed in or signed out version). `src/routes/_app/index.tsx` is removed. New: `src/routes/_app/trips/index.tsx` (carousel), `src/routes/_app/trips/all.tsx` (grid), `src/routes/_app/trips/new.tsx` (the flow). Static segments win over `$tripId`, and trip ids are UUIDs, so they never clash. `welcome.tsx` becomes a redirect. The `_app` guard and sign out point to `/`.
- **Glass panel.** A `GlassPanel` component: `bg-scrim/55` with `backdrop-blur-xl` and a hairline `border-on-cover/15`, tokens only. Where `backdrop-filter` is unsupported, the scrim goes to 80%.

## Feature design

**Data model sketch**:

New shared shape, `shared/schema/photo.ts`:

| Field | Type | Notes |
|---|---|---|
| `provider` | `'unsplash'` literal | room for another source later |
| `photoId` | string, 1..64 | Unsplash photo id |
| `baseUrl` | string, starts with `https://images.unsplash.com/` | Unsplash `urls.raw`; sizes added as parameters |
| `color` | string, `#rrggbb` | placeholder colour (lives in data, not in components, so the tokens rule holds) |
| `width`, `height` | positive integers | original size, for aspect ratio |
| `alt` | string ≤ 300, nullable | Unsplash `alt_description` |
| `place` | `placeName` | which destination it came from |
| `credit` | `{ name: string ≤ 120, profileUrl: url, photoUrl: url }` | shown with `?utm_source=trip_album&utm_medium=referral` added |

`photoRef` (cache only) = the above plus `downloadLocation: url`.

| Collection | Change | Fields | Indexes | Privacy |
|---|---|---|---|---|
| `trips` | **add** `coverPhoto: coverPhoto.nullable().optional()` | `cover` preset stays (now the fallback). `destinations` unchanged; wheel picks are stored as `"Kerala, India"` or `"India"` | none new | `coverPhoto: 'public'` in `tripPrivacy` |
| `placePhotos` (**new**, server only, not in `COLLECTIONS` privacy maps) | new | `_id` = `placeKey(name)`, `query` string, `photos: photoRef[]` (≤10), `fetchedAt` Date | TTL `{ fetchedAt: 1 }`, `expireAfterSeconds: 2592000`, added to `scripts/db-indexes.ts` | internal, never returned raw |

Relationships: trip 1:0..1 `coverPhoto` (embedded copy). `placePhotos` has no link to trips; a trip keeps its own copy, so cache expiry never breaks a cover.

On the device (Dexie, `trip-album-device`, never uploaded):

| Table | Primary key | Fields |
|---|---|---|
| `deviceCovers` | `[userId+tripId]` | `blob` (JPEG), `updatedAt` |
| `deviceSettings` | `[userId+key]` | `key: 'openingBackground'`, `blob`, `updatedAt` |

Personal photos are resized before saving: longest side 2560 px, JPEG 0.85, done with `createImageBitmap` and `OffscreenCanvas` (canvas fallback). `deviceCovers` rows for trips no longer in your trips list are removed when the list loads.

**Migration**: none. `coverPhoto` is optional, so every existing trip still validates and renders its gradient.

**API surface** (all under `/api`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/place-photos` | GET | `place` (query, `placeName`) | `{ status: 'ok' \| 'unavailable', photos: CoverPhoto[] }` (≤10, no `downloadLocation`) | signed in | 400 bad place; never 5xx for Unsplash trouble (answers `unavailable`) |
| `/trips` | GET | none | `TripCard[]`, each adds `coverPhoto: CoverPhoto \| null` | signed in | none |
| `/trips` | POST | today's fields plus optional `currency`, optional `coverPhoto: { place, photoId }` | `TripView` (adds `coverPhoto`), plus `coverPhotoDropped: true` when the photo couldn't be resolved | signed in | 400 validation; 409 as today |
| `/trips/:id` | GET | none | `TripView` adds `coverPhoto` | member | 403, 404 |
| `/trips/:id` | PATCH | adds `coverPhoto: { place, photoId } \| null` (counts as a change) | `TripView` | member | 400 validation or unknown photo; 403; 404 |
| `/invites/:token` | GET | none | `InvitePreview` adds `coverPhoto` | public | 404 |
| `/places/countries.json`, `/places/states/<CC>.json`, `/places/search.json` | static | none | place lists | public static files | 404 unknown country |

`place` in `{ place, photoId }` must equal one of the trip's destinations (on create, one of the submitted destinations). On PATCH an unresolvable photo is a 400 ("That photo isn't available anymore. Pick another.") because nothing else is lost.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Opening screen | your opening background | `deviceSettings[userId,'openingBackground']` |
| Opening screen | next trip and its cover | `GET /trips` cards: `stage`, `startDay`, `coverPhoto`; live first, else planning with the smallest `startDay` |
| Opening screen | "Day N" | `daysBetween(startDay, today in Asia/Kolkata) + 1` (`shared/time.ts`) |
| Opening screen | "in N days" | `daysBetween(today in Asia/Kolkata, startDay)` |
| Opening screen | "+N more" | `cards.length − 5` |
| Opening screen | name and avatar | session (`sessionQuery`) |
| Opening screen, signed out | scenery photo and credit | `public/scenery/opening.webp` and `src/lib/scenery.ts` |
| Carousel | order, initial focus | cards sorted by `startDay`; focus index = live, else first `planning`, else last |
| Carousel, grid | stage badge text | `stage` plus `startDay` and `endDay` (the existing Today status helper) |
| Any cover | which image | `deviceCovers[userId,tripId]` › `coverPhoto` › `COVER_STYLES[cover]` |
| Any photo | image URL | `baseUrl` + `w = ceil(element width × devicePixelRatio)` capped at 2400, `fit=crop`, `crop=entropy`, `auto=format`, `q=75` |
| Credit line | name and links | `coverPhoto.credit` (+ utm parameters) |
| Wheel | countries, states, search | `public/places/*.json` |
| Wheel | starting country | constant `HOME_COUNTRY = 'IN'` in `src/lib/places.ts` |
| Wheel | Recent row | distinct `destinations` across cached `TripCard[]`, newest `startDay` first, max 8 |
| Wheel background | photo | `GET /place-photos?place=<name>` → `photos[0]` |
| Destination stack | up to 8 photos | one `GET /place-photos` per place, interleaved round robin, first place first |
| Details | prefilled name | first destination up to the first comma |
| Details | currency default | `INR` (spec 0006 currency list) |
| Create | new trip id | client UUIDv7, as today; also the `deviceCovers` key |
| Create | fallback preset | random pick from `COVER_PRESETS`, as today |
| Create, Patch | stored `coverPhoto` | server: `placePhotos[placeKey(place)].photos` by `photoId`, else `unsplash.getPhoto(photoId)` |
| Place photos endpoint | photos | `placePhotos` cache if `fetchedAt` within 30 days, else Unsplash search, upserted |

**Key invariants**:
- A stored `coverPhoto` was always built by the server from an Unsplash response; its `baseUrl` starts with `https://images.unsplash.com/` and its `place` is one of the trip's destinations at save time. (Removing that destination later keeps the photo.)
- No personal photo, opening background or `deviceCovers` blob is ever sent to the server; nothing in `src/lib/device-db.ts` imports the API client.
- Public projections (`pickPublic`, the invite preview) carry `coverPhoto` and `cover`, never anything from the device.
- `placePhotos` is never returned whole; responses strip `downloadLocation`.
- At most one Unsplash search per place key per 30 days, apart from refreshes after errors.

**Security model**: `/place-photos` needs a session, so strangers can't burn the Unsplash quota; the signed out screen needs no photo call. Setting or clearing `coverPhoto` follows today's rule: any current member, checked through `requireTripMember`. `coverPhoto` is public level data, like `cover`: a stock place photo plus its credit, safe on the invite preview and the shared page. Searches go from the server, so Unsplash sees place names but never the person's IP or identity. The Unsplash key lives only in server environment variables. Credit names are rendered as text. Images load from `images.unsplash.com`; there is no Content Security Policy today, so none needs changing.

**Configuration required**:
- `UNSPLASH_ACCESS_KEY`: optional. The Unsplash app's Access Key, sent as `Authorization: Client-ID <key>`. The demo tier allows 50 requests an hour, which the cache makes enough for a personal app; apply for production (5000 an hour) only if it runs out.

**Critical test scenarios**:
- Happy path: turn the wheel to India, open it, rest on Kerala, add it, pick the third photo, set dates, create; the trip opens with that photo in its header, a companion sees the same photo, and the invite preview shows it with credit. Verifies **AC-15**, **AC-16**, **AC-18**, **AC-19**, **AC-20**, **AC-21**, **AC-11**, **AC-12**.
- Cache: two searches for "Kerala, India" and " kerala,  india " within 30 days make one Unsplash call. Verifies **AC-18**, **AC-23**.
- Forgery: PATCH with a `photoId` not in the cache and unknown to Unsplash answers 400; a `place` not among the destinations answers 400. Verifies **AC-13**.
- No key: with `UNSPLASH_ACCESS_KEY` unset, `/place-photos` answers `unavailable`, the wheel and stack show gradients, and create succeeds. Verifies **AC-23**, **AC-20**.
- Privacy: set your own cover and opening background, then inspect network traffic: no request carries image bytes; a companion still sees the place photo. Verifies **AC-5**, **AC-11**.
- Auth: signed out `GET /place-photos` gets 401; a non member PATCH of `coverPhoto` gets 403. Verifies **AC-13**.
- Carousel on a laptop: mouse wheel, drag, arrow buttons and keys each move one card and snap. Verifies **AC-7**.
- Offline: with the network off, the wheel turns and searches, and covers already seen load. Verifies **AC-24**.

## Build plan

Ordered for Skateboard: each slice leaves a whole app someone would use, in the order you chose.

**Slice 1: Place photos as covers, the carousel and the grid**
1. [x] Add `shared/schema/photo.ts` (`coverPhoto`, `photoRef`, `placeKey`), add `coverPhoto` to `tripDoc` and `tripPrivacy`, add `coverPhoto` to `TripCard`, `TripView`, `InvitePreview` and to `server/domain/trip-view.ts`; add the `placePhotos` TTL index to `scripts/db-indexes.ts`. Satisfies **AC-11**, **AC-14**
2. [x] Unsplash client behind an interface (`server/photos/unsplash.ts`, `server/photos/index.ts` with a fake), optional `UNSPLASH_ACCESS_KEY` in `server/env.ts` and `.env.example`, the cache module (`server/photos/place-photos.ts`) and `GET /place-photos` route. Satisfies **AC-18**, **AC-23**
3. [x] Accept `coverPhoto: { place, photoId } | null` in `patchTripInput` and `createTripInput` (plus optional `currency` on create); resolve on the server, track the download in the background, fail soft on create. Satisfies **AC-13**, **AC-21**, **AC-23**
4. [x] `PhotoCover` (extends `Cover`: placeholder colour, sized URL, fade in, gradient fallback), `PhotoCredit`, `useResolvedCover`; use them in `Hero`, `CoverCard`, the trip header and the invite preview. Satisfies **AC-11**, **AC-12**, **AC-27**
5. [x] `PhotoStack` component and the Trip details Cover section (choose a place photo, remove place photo, gradient picker relabelled). Satisfies **AC-13**, **AC-20**
6. [x] `/trips` carousel (`TripCarousel`: scroll snap, focus scale, drag, wheel, arrows, keys) and `/trips/all` grid, with loading, empty and error states; Workbox `unsplash-images` runtime cache. Satisfies **AC-6**, **AC-7**, **AC-8**, **AC-9**, **AC-24**, **AC-26**
7. [x] Route check script `scripts/check-place-photos.ts` (fake client: cache hit, normalised key, forgery 400s, no key, permission matrix). Satisfies **AC-13**, **AC-23**

**Slice 2: The opening screen**
8. [x] Bundle the scenery (`public/scenery/opening.webp`, `src/lib/scenery.ts`). Move home to `src/routes/index.tsx` with both signed in and signed out versions; delete `src/routes/_app/index.tsx`; `/welcome` redirects; the `_app` guard and sign out go to `/`. Satisfies **AC-1**, **AC-4**
9. [x] Headline, trip names list, "+N more", "Plan a trip" when empty, the "+ New trip" pill. Satisfies **AC-2**, **AC-3**
10. [x] Grow transitions (`view-transition-name` per cover, router view transitions) from the opening screen, carousel and grid into the trip header. Satisfies **AC-10**, **AC-26**

**Slice 3: The destination wheel and the new trip flow**
11. [x] `scripts/build-places.ts` and the committed `public/places/` files; precache `countries.json` and `search.json`; runtime cache the state files; `src/lib/places.ts` loaders with `HOME_COUNTRY`. Satisfies **AC-15**, **AC-16**, **AC-17**, **AC-24**
12. [x] `DestinationWheel` (scroll snap arc, listbox semantics, keys, breadcrumb, "Add" pill, rest to load background with crossfade) and search. Satisfies **AC-15**, **AC-16**, **AC-17**, **AC-18**, **AC-26**
13. [x] `/trips/new` with `?step=`: Recent row, place chips, destination step using `PhotoStack`, details step on `GlassPanel`, create, grow into the trip; retire the create mode of `TripFormSheet` (the edit mode stays). Satisfies **AC-19**, **AC-20**, **AC-21**, **AC-22**, **AC-10**

**Slice 4: Your own photos, on the device**
14. [x] Install Dexie; `src/lib/device-db.ts` with `deviceCovers` and `deviceSettings`, resize helper, `storage.persist()` request, cleanup of rows for trips you've left. Satisfies **AC-5**, **AC-25**
15. [x] "Use my own photo" and "Remove my photo" in Trip details and on the destination step; resolved cover reads the device first. Satisfies **AC-11**, **AC-13**, **AC-20**, **AC-25**
16. [x] "Opening background" in the account menu. Satisfies **AC-5**, **AC-1**
17. [x] Update `design.md` (photo covers, scrims, credit line, glass panel, motion) and add the new components to `/dev/ui`. Satisfies **AC-12**, **AC-26**

## Consequences

**Positive**:
- The app gets the premium, photo led look you asked for, with one visual language from opening screen to trip header.
- No personal photo is uploaded, so the scope's settled rule stays true without any change.
- Every trip still renders with no key, no network or no photo, because gradients remain the fallback.
- The cached proxy keeps Unsplash calls to roughly one per place per month.

**Negative / tradeoffs**:
- A new outside dependency: if Unsplash changes its terms or free tier, covers fall back to gradients until another source is wired in behind the same interface.
- Place names are sent to Unsplash (from the server, not from people's phones).
- Your own photos don't follow you to another device and vanish if the browser clears storage.
- Hotlinked images mean the first view of a photo needs a network; offline only works for photos already seen.
- The wheel and carousel are custom code (the scroll physics come from the browser, but the arc maths, focus and drag are ours), more to maintain than a library.
- The data files add about 150 KB of static files (around 40 KB compressed to download for the precached ones).
- View transitions don't run in every browser; some people get a plain page change.

**Neutral**:
- Spec 0005's home (AC-1) and create sheet (AC-2) are replaced by this spec; its edit flow stays. Spec 0003's welcome screen (AC-12) and the "covers are gradients" note are replaced too.
- `design.md` and `src/lib/covers.ts` comments need to say covers can be photos.
- The shared itinerary (#19) will pick up `coverPhoto` automatically, since it is public.

## Migration plan

**Strategy**: no data migration; a route replacement shipped in slices.
**Phases**:
1. Slice 1 adds `/trips` and `/trips/all` beside today's home; the old home still works.
2. Slice 2 swaps `/` to the opening screen and retires `/welcome` (redirect kept).
3. Slice 3 replaces the create sheet with `/trips/new`.
4. Slice 4 adds device photos.
**Rollback**: each slice is revertable by one commit. `coverPhoto` is optional, so reverting code leaves stored photos harmless and unread.
**Risks**: a broken guard redirect after moving `/` out of `_app` (covered by the slice 2 check of signed out and signed in visits to `/`, `/trips` and `/welcome?redirect=...`).

## Follow-up

- [ ] Update spec 0005: mark AC-1 (home) and AC-2 (create sheet) as replaced by spec 0008, and add `coverPhoto` and `currency` to its API table.
- [ ] Update spec 0003: mark AC-12 (welcome screen) as replaced by spec 0008, and note that covers may now be photos.
- [ ] Update `design.md` (in slice 4): photo covers, the scrim contrast rule on real photos, credit line, glass panel, carousel and wheel motion.
- [x] Add a clarifying line to the scope's settled decisions: "Place photos for covers come from Unsplash; your own photos still never leave your device." (done when this spec was enrolled)
- [ ] Sign up for an Unsplash developer app and set `UNSPLASH_ACCESS_KEY` locally and in Vercel. Apply for production access only if the demo limit is reached.
- [ ] Agent Skills or MCP servers for Unsplash and Dexie: not searched now (your choice); look again if the build struggles with either.
- [x] Cities in the wheel and a "Surprise me" spin: added to the scope's Deferred list.
- [ ] No root `AGENTS.md` exists yet; `/audit` (scope feature #2) should capture the new conventions (photo covers, device photos in Dexie).
