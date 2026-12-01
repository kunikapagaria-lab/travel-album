# 0008. Rationale: trip home redesign

The decision record behind [index.md](index.md). `/develop` builds from the index; this file explains why.

## Context

Home today is a vertical list of small gradient cards grouped by stage (spec 0005, AC-1). On a laptop it leaves most of the screen empty, and the gradients, chosen in spec 0003 because personal photos never leave the device, make every trip look alike. The owner wrote a brief (`docs/design-refs/trip-home-redesign-brief.md`) for one continuous, photo led journey: an opening screen, a sideways trips carousel, a grid, and a new trip flow that starts with a wheel of places, where the place's photo travels from the wheel to the cover to the trip header.

The forces are these. The app is a personal, free tier project built by one person, so every new service must cost nothing and run itself. The scope's settled rule says personal photos stay on the device and are never uploaded. The cover is a public level field today, shown on the signed out invite preview and planned for the shared itinerary, so whatever fills it must be safe for strangers to see. `design.md` demands tokens only, readable text on covers, 44 px targets and full keyboard use, and those rules must now hold over real, unpredictable photos. The app must also keep working offline (#11), and a phone's browser storage can be cleared at any time.

Real place photos need a source with clear rights and attribution rules, a rate limit that fits the free tier, and a way to avoid repeated calls as someone turns a wheel through 250 countries. The wheel needs country and state data that loads fast and works without a network. And the `cover` field is a closed enum, so it can't hold a photo without a schema change that must not break the two trips that already exist.

Not deciding means either keeping a home the owner wants replaced, or letting the build invent a photo source, a storage rule and a privacy boundary on the fly, which is exactly where a personal photo could leak onto a public page.

## Options considered

### Option 1: Photo covers stored in R2, shared with the group

Fetch a place photo, copy it into the private R2 bucket from spec 0007, and let members upload their own cover photo there too, shared with the whole group.

**Pros**:
- One storage path for all cover images; a personal cover follows you to every device and every companion sees it.
- Images serve from our own bucket, so no dependency on a photo service at view time.

**Cons**:
- Breaks the settled rule that personal photos are never uploaded, and makes the cover unsafe for public pages.
- R2 is not set up yet, so the whole redesign would wait on it.
- Copying Unsplash images into our storage conflicts with its hotlinking rule; it would push us to Pixabay, whose catalogue fits travel covers less well.

### Option 2: Unsplash through a cached server proxy, personal photos on the device (chosen)

An optional `coverPhoto` filled by the server from a cached Unsplash search; images hotlinked from Unsplash; personal covers and the opening background in IndexedDB (Dexie) on the device only; gradients stay as the fallback.

**Pros**:
- Keeps the settled photo rule intact and the public cover safe.
- Needs no R2 and no new paid service; the cache keeps calls near one per place per month.
- Additive schema, no migration; everything still works with no key or no network.

**Cons**:
- Depends on Unsplash's terms and free tier.
- Personal photos don't sync between devices and can be lost when storage is cleared.
- Hotlinked photos need a network on first view.

### Option 3: Photos fetched in the browser, nothing stored on the server

The app calls a photo API directly from the browser and keeps only the chosen image URL on the trip.

**Pros**:
- The least server code.

**Cons**:
- Exposes the API key in the app bundle and sends every person's IP and searches to the provider.
- No shared cache, so the wheel would hit the rate limit quickly.
- A client controlled URL on a public field lets anyone plant any image on an invite page.

### Option 4: Keep gradients, redesign the layout only

Build the opening screen, carousel and wheel, but keep gradient covers.

**Pros**:
- No outside service, no privacy questions, the smallest build.

**Cons**:
- Misses the brief's central idea: the place photo that travels from the wheel to the trip.
- Big photo cards with gradients look emptier than today's list.

## Rationale

Option 2 is the only one that delivers the brief's core idea, a real photo of the place, while honouring both hard constraints from Context: personal photos never leave the device, and the public cover stays safe for strangers. It does that by drawing a clean line. Shared, public covers come from a stock library and are built by the server. Personal photos live only in the browser and are layered on top for that one person. The resolution order (device, then place photo, then gradient) makes every failure mode degrade into something that still looks intentional.

Unsplash fits a travel app better than Pexels or Wikimedia, because landscape and destination photography is its strength, and its hotlinking rule suits us: we store a URL and a credit, not image bytes, so R2 stays out of the critical path. The proxy exists for three reasons from Context: the key must not ship in the bundle, the free tier's 50 calls an hour only holds with a shared cache, and a client supplied URL on a public field would be a way to plant images. Having the server rebuild the photo from Unsplash's own data, with the client naming only an id, closes that hole for the cost of one lookup.

Building the wheel and carousel on native scroll snap, rather than a library or custom physics, follows from the owner wanting phone and laptop to feel equally good. Browser scrolling already gives the right momentum on iPhone and trackpads, and a real scrolling list is accessible by default. Bundling country and state files fits the offline goal and costs a few tens of kilobytes, far less than a places API's latency, key and bill. Keeping place names as plain strings ("Kerala, India") was the owner's call to avoid a migration; the price is no place codes for a future map, which a later spec can add beside the names.

### Owner decisions recorded in the design conversation (2026-12-01)

Opening background is any photo kept on the device. "See all trips" opens the carousel first. The headline follows your next trip. Signed out gets the same screen and `/welcome` goes. The bottom right list shows live and upcoming first, then "+N more". "+ New trip" appears on the opening screen, the carousel and the grid. Motion: swipe, snap, a larger focused card, and grow transitions. The trip page changes its header only. The wheel opens on countries centred on India with a Recent row, plus a breadcrumb; no free text places and no vibration. Both country and state can be added. The default cover is the one picked in the stack. Photos come from Unsplash. Your own cover stays on your device, just for you. State data is bundled per country. Public pages show only the place photo or gradient. The default background is your next trip's cover, else the scenery. Existing trips keep their gradients until someone chooses a photo. Wheel photos load when it settles, cached for 30 days. The carousel is chronological and focuses on the live or next trip. Places are kept as names. The cache is MongoDB with a TTL. The stack holds up to 8 photos. Credit shows on full views. The carousel is native scroll snap. The wheel is a custom scroll snap list. The scenery is one credited Unsplash photo. The background setting lives in the account menu. Photos are cached offline now. Build order: photos and carousel, then the opening screen, then the wheel, then your own photos.
