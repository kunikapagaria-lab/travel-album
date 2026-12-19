# 0024. Shareable itinerary link

**Date**: 2026-12-19
**Status**: In Progress

## Summary

The owner of a trip can turn the plan into a cleaned up, read only page that anyone can open from a link, with no account. The owner previews it, hides items or bookings they do not want shown, picks whether rough costs appear, and presses Publish. The page is a frozen copy (a snapshot), so later edits to the plan never leak out until the owner presses Update. Most of the data design was already fixed in spec 0002, so this spec adds the owner screen, six small API routes, the public page and a chat link preview.

## Context

Spec 0002 settled the privacy rules and the record for a shared itinerary: a `sharedItineraries` collection, a 16 byte random address, hide lists, a costs switch, and a pure function `toPublicItinerary` that copies only public fields. That function is already built in `server/public/itinerary.ts` and tested. What does not exist yet is any route, screen or page that uses it. Nobody can publish, preview, copy a link or open one.

The product rules shape the work. The shared page must never carry tickets, booking references, phone numbers, contacts, attachments or expenses. Photos stay on your device, so the page can only show the shared place photo already used as the trip cover. The app is a single page app on Vercel with a Hono API, so a visitor who is not signed in needs a route outside the signed in area, and chat apps (WhatsApp, iMessage) do not run the app, so a plain single page link shows only the generic app title and no picture. Everything must stay free, with no new service or key.

If nothing is decided, the plan can only be shared as screenshots, and the Release 7 PDF (#20) has no content source to match.

## Requirements

**User stories**:
- As the trip owner, I want to preview a cleaned up itinerary and hide anything I do not want shown, so that I share only what I choose.
- As the trip owner, I want one link I can paste in a chat, so that friends and family can see the plan without an account.
- As the trip owner, I want to turn the link off for good, so that I can stop people seeing the trip.
- As a visitor, I want a simple page that reads well on a phone, so that I can follow the plan day by day.
- As a companion, I want sharing to be the owner's call, so that nobody publishes our trip by accident.

**Acceptance criteria**:

*Managing the link (owner)*
- **AC-1**: The trip owner has a Share page at `/trips/$tripId/share`, opened from the dots menu. It shows a preview of the public page, a list of the trip's items and bookings with a hide switch on each, a costs switch (off by default), and the state: not shared, or shared with the link.
- **AC-2**: Hide choices and the costs switch are saved as you change them, before anything is published (a draft). The preview always reflects them.
- **AC-3**: "Publish" makes the page public and shows the link with a Copy button. The first publish creates a new random address. The link has the form `<site address>/s/<slug>`.
- **AC-4**: When the trip's plan has changed since publishing, Share shows "Changed since you published" with an "Update" button. Update refreshes the page and keeps the same address. When nothing changed, no such line shows.
- **AC-5**: "Turn off" removes the page at once. The old address then shows "This itinerary isn't shared" (404). Publishing again later makes a new address, never the old one.
- **AC-6**: Publish is blocked with "Nothing to share yet" when the preview has no entries.
- **AC-7**: Only the trip owner sees the Share entry in the dots menu. Any other member who opens `/trips/$tripId/share` goes to Plan, and the owner routes answer 403 to them.
- **AC-8**: Share needs a signal. Offline, the page says so and its buttons are off. Nothing is queued.

*What the public page shows*
- **AC-9**: The page at `/s/<slug>` opens with no sign in. It shows the trip name, dates, destinations, the place photo cover with its credit (or the gradient cover when there is no place photo), then one section per trip day with a day title if set and its entries in time order, then a small "Made with Trip Album" line.
- **AC-10**: An item entry shows title, category, time, place name and tip. A booking entry shows its type, times, and from and to names only. A rough cost shows on items only when the owner turned costs on, with the trip currency.
- **AC-11**: The page never contains tickets, booking references, seat, price, provider, notes, phone numbers, contacts, attachments, addresses or map pins, expenses, member names or emails, or any personal photo. The privacy test from spec 0002 (AC-5) also runs on the stored snapshot.
- **AC-12**: Hidden items and hidden bookings are absent from the page and from the preview. Items with no day and bookings outside the trip dates are left out (spec 0002 placement rules).
- **AC-13**: The page reads from 360px wide up in light and dark, every link and button is at least 44px high with a visible focus ring, headings go in order, and times and costs are text.

*Link preview, search engines and caching*
- **AC-14**: Opening `/s/<slug>` serves the app with the trip name, a short description and the cover picture in the page head, so chat apps show a title and picture. An unknown or turned off address gets neutral tags with no trip details.
- **AC-15**: Shared pages ask search engines not to index them (`noindex` tag and `X-Robots-Tag` header), on both the page and the public data route.
- **AC-16**: The public data route sends `Cache-Control: public, max-age=60`. A turned off address can keep showing for up to 60 seconds in a cache.

*Safety*
- **AC-17**: An unknown, malformed, turned off or never published address all give the same 404 answer. The route does a single lookup by address and never reads live trip data.
- **AC-18**: Deleting the trip deletes its share record. Handing over ownership keeps the link working and makes the new owner the one who can manage it.
- **AC-19**: Publishing or turning off twice in a row, or from two devices at once, ends in one consistent state (one record per trip, never two addresses).

## Options considered

### Option 1: Frozen copy served by a public route, with a head injected page for previews

The owner publishes a snapshot. The visitor's page reads it by address from a no sign in API route. A small Vercel route for `/s/:slug` serves the app's `index.html` with the trip name and cover filled into the head.

**Pros**:
- Matches spec 0002 and reuses the built `toPublicItinerary`.
- Nothing private can leak by accident: the public route reads one stored copy and never live data.
- Chat apps show a title and picture, and no new service or key is needed.

**Cons**:
- The copy goes stale, so the owner must press Update (softened by the "Changed since you published" line).
- The head injection route is one more moving part to test.

### Option 2: A live public page that reads the current plan

The public route builds the page from live items and bookings on every open.

**Pros**:
- Always current, with no Update button.

**Cons**:
- A half edited plan or a newly added detail shows up with no review.
- The public route would read live trip data, which spec 0002 forbids.
- Every open runs the privacy filter against the database.

### Option 3: Plain single page app link, no head injection

Same as Option 1 but the link has no preview tags.

**Pros**:
- Least to build and test.

**Cons**:
- Chat apps show only the generic app title with no picture, which is the main way people send a link.

## Decision

**Chosen option**: Option 1: Frozen copy served by a public route, with a head injected page for previews

The owner publishes a snapshot of the cleaned up itinerary, and visitors read that stored copy by a random address, with chat link previews and no search indexing.

**Implementation skills**: none needed (no new tool).

## Rationale

Spec 0002 already chose a stored snapshot, and the project rule that nothing private may reach a stranger is easiest to keep when the public route can only read one prebuilt copy. A live page (Option 2) would turn every privacy bug in the filter into an instant leak, and a stale page is a mild annoyance by comparison, so the cost of the Update button is worth paying. The head injection (over Option 3) is the only part that is not strictly needed, but a link that arrives in WhatsApp with a title and picture is the normal way a trip gets shared, and the route is small.

Two choices were mine. First, Update keeps the address while Turn off then Publish makes a new one. This gives the owner a way to truly cut people off while not breaking links on a simple refresh. Second, the owner must press Update (no auto refresh), because publishing is a decision to show things to the world and should always be a deliberate act.

The usual advice is to rate limit any public endpoint. You chose not to, and the reasons hold here: the address is 16 random bytes and cannot be guessed, a 60 second cache keeps repeat opens off the database, and a counter store would be a new moving part. If abuse shows up, add limits then.

## Feature design

**Data model sketch**: the `sharedItineraries` record from spec 0002, with one added field.

| Field | Type | Notes |
|---|---|---|
| `tripId` | string, unique | One record per trip. Deleted with the trip. |
| `slug` | base64url of 16 random bytes, nullable | The public address. Sparse unique index. Null when turned off. |
| `publishedAt` | UTC ISO, nullable | Null is a draft. |
| `publishedBy` | user id, nullable | The owner who published. |
| `hiddenItemIds`, `hiddenBookingIds` | string arrays | Saved from the first preview. Ids that no longer exist are dropped on save and on publish. |
| `showCosts` | boolean, default false | Only the typed rough cost per item. |
| `snapshot` | public shape from spec 0002, plus `trip.coverPhoto` | Built only by `toPublicItinerary`. `coverPhoto` is the trip's place photo with its credit (public level), or absent. |
| `publishedRev` | integer, nullable | **New.** The trip's `rev` when the snapshot was built. |

The trip itself never stores your own device cover, only the `cover` gradient key and the optional place photo `coverPhoto`, both already public level, so no personal photo can reach the snapshot.

**State transitions**:
- draft (no `slug`) → published (`slug`, `publishedAt`, `snapshot`, `publishedRev` set) by Publish
- published → published (same `slug`, new `snapshot`, `publishedAt` and `publishedRev`) by Update
- published → draft (`slug`, `snapshot`, `publishedAt`, `publishedRev` cleared, hides kept) by Turn off

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/trips/:id/share` | GET | none | `{ state, slug?, publishedAt?, hiddenItemIds, hiddenBookingIds, showCosts, changedSincePublish, preview }` | owner | 403 not owner, 404 |
| `/api/trips/:id/share` | PUT | `hiddenItemIds: string[]`, `hiddenBookingIds: string[]`, `showCosts: boolean` (all req) | same as GET | owner | 403, 404, 422 (bad ids or too many) |
| `/api/trips/:id/share/publish` | POST | none | same as GET | owner | 403, 404, 409 (nothing to share) |
| `/api/trips/:id/share/publish` | DELETE | none | same as GET (draft) | owner | 403, 404 |
| `/api/public/itinerary/:slug` | GET | `slug` (path) | `{ snapshot, publishedAt }` | none | 404 (any unknown or off address) |
| `/s/:slug` | GET | `slug` (path) | the app's `index.html` with trip name, description and cover in the head | none | none (an unknown address gets neutral tags and the app shows the 404 state) |

Publish when already published is an Update (keeps `slug`). Publish and Turn off are idempotent (safe to repeat). The preview in GET is built by `toPublicItinerary` from live data and the saved hides, so it is exactly what Publish would store.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Share page | Is the viewer the owner | the signed in user id against `trips.ownerId` (spec 0002 membership check) |
| Share page | The list to hide (titles of items and bookings) | the app's saved `itemsQuery` and `bookingsQuery`, hide state from the GET |
| Share page | The link text | `window.location.origin` + `/s/` + `slug` from the GET |
| Preview and snapshot | Entries, categories, place names, tips | `toPublicItinerary(trip, items, bookings, { hiddenItemIds, hiddenBookingIds, showCosts })` |
| Preview and snapshot | Costs and currency | `items.estimatedCost` and `trips.currency`, only when `showCosts` |
| Preview and snapshot | Cover and credit | `trips.cover` and `trips.coverPhoto` |
| Changed since you published | The flag | `trips.rev` greater than `publishedRev` |
| Publish | The address | 16 bytes from the server's crypto random source, base64url, on first publish only |
| Publish | Date and who | server clock (UTC ISO) and the signed in user id |
| Public page | Trip, days, entries | `snapshot` from the public route |
| Public page | Times shown | the snapshot's UTC moments shown in India time (`Asia/Kolkata`), as everywhere in the app |
| Head tags | Title and description | `snapshot.trip.name` and its dates and destinations |
| Head tags | Cover picture address | `snapshot.trip.coverPhoto.baseUrl` (absolute https already), else none |
| Head tags | Page address (`og:url`) | the request's own origin plus the path |

**Key invariants**:
- The public routes read only `sharedItineraries` by `slug`. They never read trips, items, bookings or any live collection.
- `snapshot` is built only by `toPublicItinerary`, which copies by allowlist. No code deletes fields from a full document to make a snapshot.
- At most one record per trip, and at most one live `slug` per record. `slug` is unique across records.
- Turning off clears `slug`, `snapshot`, `publishedAt` and `publishedRev` in one write.
- The page never writes anything, and the visitor sends nothing but the address.

**Security model**: Owner routes require a signed in trip owner (membership check, then owner check). Visitors need no account and can read only `{ snapshot, publishedAt }` for a live address. The address is 16 random bytes, so it cannot be guessed, but anyone who has the link can open and forward it, so the owner is told so on the Share page ("Anyone with the link can see this"). Public routes send `noindex`. The head injection escapes every trip value it writes into the page head (name, description, destinations) so a trip name cannot inject markup. No regulated data is involved. Phone numbers, emails and addresses never enter the snapshot.

**Configuration required**: none. The route uses the existing database connection and the deployed `index.html`.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: owner hides one item, turns costs on, publishes, copies the link, and a signed out browser opens `/s/<slug>` and sees the right days and entries, verifies **AC-1, AC-2, AC-3, AC-9, AC-10, AC-12**
- Privacy: a trip with bookings (reference, seat, price), contacts, attachments, expenses and an own photo cover produces a stored snapshot where every leaf path is public level, and none of those values appear anywhere in the public response, verifies **AC-11, AC-17**
- Stale and update: edit the plan after publishing and Share shows "Changed since you published"; Update keeps the address and shows the new content, verifies **AC-4**
- Turn off: after Turn off the old address returns 404 and the page shows "isn't shared"; publishing again gives a different address, verifies **AC-5, AC-17**
- Empty: a trip with every entry hidden cannot be published (409, "Nothing to share yet"), verifies **AC-6**
- Permissions: a companion who is not the owner gets 403 on all four owner routes, has no menu entry, and is sent to Plan from the Share address, verifies **AC-7**
- Offline: Share offline shows the "needs a signal" line and disabled buttons, verifies **AC-8**
- Preview tags: the `/s/<slug>` response head has the trip name and cover for a live address, neutral tags for an unknown one, and a trip name containing `"><script>` is escaped, verifies **AC-14**
- Headers: both public routes send `noindex`, and the data route sends the 60 second cache header, verifies **AC-15, AC-16**
- Concurrency: two Publish calls at once leave one record and one address, verifies **AC-19**
- Cleanup: deleting the trip removes the share record; handing over ownership keeps the link and moves control, verifies **AC-18**
- Phone: the page and the Share screen show no clipped or overlapping item at 360px and read in both themes, verifies **AC-13**

## Build plan

Approach: Skateboard (the project default). The first slice is the thinnest whole thing a person could use: publish a plain copy and open it by link. Hides, costs, previews and polish come after.

1. [x] Add `publishedRev` to the shared schema and privacy map, add `trip.coverPhoto` to `toPublicItinerary` with a test, and create the indexes (unique `tripId`, sparse unique `slug`) in `pnpm db:indexes`, satisfies **AC-9, AC-11, AC-17, AC-19**
2. [x] Server share logic in `server/share/` and owner routes `GET`, `POST publish`, `DELETE publish` in `server/routes/share.ts`: owner check, new slug on first publish, same slug on Update, atomic upsert by `tripId`, 409 when empty, satisfies **AC-3, AC-4, AC-5, AC-6, AC-7, AC-19**
3. [x] The public data route `GET /api/public/itinerary/:slug` outside the sign in guard, with the single lookup, the same 404 for every miss, `noindex` and the 60 second cache, satisfies **AC-15, AC-16, AC-17**
4. [x] The public page `src/routes/s.$slug.tsx` (outside the signed in area): header, cover with credit, days and entries, the Made with line, the not shared state, 360px and both themes, satisfies **AC-9, AC-10, AC-12, AC-13**
5. [x] The Share page `src/routes/_app/trips/$tripId/share.tsx` and the dots menu entry for the owner: state, Publish, Copy link, Turn off, the "anyone with the link" note, the offline line, and the redirect for non owners, satisfies **AC-1, AC-3, AC-5, AC-7, AC-8**
6. [x] The `PUT` route plus the hide switches, the costs switch and the live preview, satisfies **AC-1, AC-2, AC-12**
7. [x] The "Changed since you published" line and Update button from `publishedRev`, satisfies **AC-4**
8. [x] Link preview route: a Vercel rewrite for `/s/:slug` to a function that reads the deployed `index.html`, escapes and injects the head tags and `noindex`, and falls back to neutral tags, satisfies **AC-14, AC-15**
9. [x] Trip delete cascade and ownership handover handling, route checks (`pnpm check:share`) and tests in `tests/share.test.ts`, satisfies **AC-18, AC-19** and the scenarios above
10. [x] Update the scope and note in specs 0002 and 0020 that the PDF reads the same snapshot, satisfies the scope tidy

## Consequences

**Positive**:
- A trip can be shared with one link and no account, and the owner controls exactly what shows.
- The public route can only ever return a prebuilt, privacy filtered copy.
- Release 7's PDF (#20) can reuse the same snapshot and hide choices.
- No new service, key or cost.

**Negative / tradeoffs**:
- The shared page goes stale until the owner presses Update.
- Anyone who has the link can forward it, and a turned off link can keep showing for up to 60 seconds from a cache.
- There is no rate limit on the public route (a conscious choice, see Rationale).
- The head injection route is an extra function that must keep working when `index.html` changes.
- Only the owner can manage sharing, so a busy owner can hold things up for the group.

**Neutral**:
- The shared page shows Unsplash or Wikimedia place photos with their credit, never your own photos.
- The public page uses the app's own look, with no sign in prompt and no tracking.
- A new database collection and two indexes are added (`pnpm db:indexes` is idempotent).

## Follow-up

- [ ] `changedSincePublish` is worked out by comparing the stored page with a fresh preview, so a changed hide or costs switch counts too. `publishedRev` is still stored as designed but is not read yet. Tell `/architect` if it should be dropped or used.
- [ ] Share link controls (the Deferred item): a per link switch to allow search engines, and an expiry date, if people ask.
- [ ] Add rate limiting to the public route if abuse is ever seen.
- [ ] Spec 0020 (Itinerary PDF) should read the same snapshot and hide choices, so the PDF and the page cannot disagree.
- [ ] Decide whether a companion should be able to ask the owner to publish, if the owner only rule proves annoying.
