# Brief: opening screen, destination wheel, place photo covers, trips carousel

Input for `/architect`. Written 2026-12-01 from a design conversation. It records what the owner decided and what is still open; `/architect` turns it into a spec and owns every decision marked open.

## The idea in one line

One continuous journey with one look: full screen photos, place names in the big serif, small spaced capital labels, cream pill buttons, dark glassy panels. The same place photo travels with a trip, from the wheel where you pick the place, to the cover, to the trip header and the trip cards.

## References

| File | What to take from it |
|---|---|
| `current-trips-home.png` | Today's Trips home: a vertical list of small gradient cards, mostly empty on a laptop. This is what is being replaced. |
| `opening-screen-faraway.png` | The opening screen: full screen scenery photo, wordmark top left, account top right, big serif headline on the left, cream pill button, a small list of trip names bottom right. (Close to the existing `front-page-welcome.png`.) |
| `trips-carousel-journey.png` | The trips page: tall photo cards in a sideways row with smooth momentum and snap, one in focus, the next peeking in, small floating badges. Take the feel only, not the globe, the "AI" text or the cloud backdrop. |
| `destination-wheel.png` | New trip: a semicircle wheel of place names on the left, the centred one big in serif; search top right. Then a destination screen with the place name huge at the top and a stack of photo cards. |

## Decided by the owner

1. **Opening screen** is the first thing you see when the app opens.
   - Full screen scenery photo by default. You can change it in settings to a photo of your own.
   - Top right: Sign in when signed out; your name or avatar when signed in.
   - Left: a big serif headline and a cream pill button, "See all trips".
   - Bottom right: the names of your trips; tap one to open that trip.
2. **Trips page** scrolls sideways: big photo cards, smooth momentum, snap to a card. It works on a phone (swipe) and on a laptop (trackpad, mouse wheel, drag, arrow buttons).
3. **See all** opens a grid of every trip card; tap any to open it.
4. **Cover photos:** each trip's default cover is a photo of its place, found automatically online. You can optionally replace it with your own photo; removing yours brings the place photo back.
5. **New trip starts with a destination wheel:**
   - A semicircle you scroll; the centred name is large and highlighted, the rest fade toward the edges.
   - First level is countries. Choosing one turns the wheel into a smaller semicircle of that country's states or places.
   - **Country and state only for now.** Cities come later.
   - Search is always available.
   - **The background changes as the wheel turns** to a photo of the centred place, and that photo becomes the trip's cover.
   - **Several places per trip.** Each confirmed place drops into a row of photo chips; their order is the route.
6. **Destination screen** after the wheel: the place name huge in serif, and a stack of photos to swipe through to pick the cover, or "Use my own photo".
7. **Details step** on a glassy panel over that photo: trip name (prefilled from the place), dates, currency, then a cream "Create trip" pill.
8. **Continuity:** the chosen photo grows smoothly into the trip page header, and a trip card grows into its trip the same way.

## Suggested in the conversation, not yet confirmed

- A breadcrumb above the wheel ("India › Kerala") to zoom back out.
- The wheel opens on the home country (India), with a "Recent" row of places used before.
- A soft snap and a small vibration tick per name on Android (iPhone browsers do not allow vibration).
- Laptop: mouse wheel or trackpad turns the wheel, arrow keys move one name at a time, typing jumps into search.
- Any typed place can be kept even if it is not in the list.
- The wheel also works as a plain list for screen readers and keyboards.
- Later, maybe: a "Surprise me" spin.

## Open questions to ask the owner

1. **"Show the person's profile photo as the background":** the small sign in avatar (blurry at full screen), or any photo you upload?
2. **"See all trips"** on the opening screen: open the sideways cards (with See all to the grid from there), or go straight to the grid?
3. **Headline:** a fixed line, a greeting ("Hi Kunika, where to next?"), or one that changes, for example to your next trip ("Kerala in 10 days")?
4. **Signed out:** the same opening screen with a Sign in button and no trip list, replacing today's `/welcome`?
5. **Many trips:** the bottom right list fits 4 or 5 names. Show the next upcoming first, then "and N more"?
6. **Where "+ New trip" lives:** top right next to your name (like "Book a trip" in the reference), or on the trips page?
7. **Motion level:** smooth swipe and snap only, or richer (the focused card a little larger, gentle parallax on the photo)?
8. **Does the trip page itself change** (header, Tickets cards), or only the home, the trips page and the new trip flow?

## Decisions owed (for `/architect`)

- **Photo source** for place photos (Unsplash, Pexels or similar): API key, attribution rules, whether photos may be cached or stored, rate limits, and what shows when no photo is found (the current gradients are the natural fallback).
- **Place data** for the wheel: countries (about 250, small enough to ship with the app) and states per country (a dataset that adds size, or a places service). Where each place's photo search term comes from.
- **Which place picks the default cover** when a trip has several (the first in the route, or the one chosen in the photo stack).
- **Custom photo storage:** most likely the private R2 bucket from spec 0007, which is not set up yet.
- **Data model change:** `cover` is a preset key enum today (`shared/schema/trip.ts`), rendered through `src/lib/covers.ts`. It needs room for "place photo" and "your own photo" without breaking existing trips.
- **Privacy:**
  - The cover is `public` today (shown on the invite preview and planned for the shared itinerary). A place photo is fine there; a personal photo may not be.
  - The scope's settled decision says **photos stay on your own device and are never uploaded**, and `design.md` says covers are gradients for the same reason. A custom cover upload, and a custom opening screen background, change that decision. Confirm with the owner and update the scope and `design.md`.
  - Searching a place sends its name to an outside service.
- **Opening screen background in settings:** stored per person (on the server or only on the device).
- **Specs touched:** 0003 (design system, covers), 0005 (trips home, create trip, invite preview), and later 0019 (shared itinerary header).

## Constraints from what exists

- `design.md` rules: tokens only, cream only on covers, Instrument Serif for display words, `.on-cover` text and focus rules, contrast checks for text on covers (they must hold on real photos too, not only on the gradients).
- Trips can already hold up to 20 destinations (`tripPlaces`), which fits "several places".
- Mobile first with a 768px breakpoint; everything must also work well on a laptop.
- Offline (#11) will need cached cover photos so trips still look right with no signal.

## Suggested build slices (after the spec)

1. Place photos as covers, plus the sideways trips page and the See all grid.
2. The opening screen.
3. The destination wheel and the new trip flow.
4. Custom photos (cover and background), after the R2 setup.
