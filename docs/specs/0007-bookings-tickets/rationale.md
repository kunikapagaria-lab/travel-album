# 0007. Bookings and tickets: rationale

The decision record behind [index.md](index.md). `/develop` builds from `index.md` and can skip this file.

## Context

On the road, the most stressful moments are at counters: the airline asks for the PNR, the hotel for the voucher, the bus conductor for the seat. The group's bookings are scattered across email inboxes and one person's phone. This feature gives the trip one shared place for them, entered by hand (ticket parsing is deferred), and puts each booking into the day plan so the itinerary reflects reality.

Spec 0002 already fixed the booking record: seven types, each with its own detail fields, shared fields for reference, seat, price and times, a list of travellers, and file records that live under the trip in R2. Spec 0001 fixed how files move: the API signs short lived upload and download links after the membership check, files go straight between the phone and R2, and the bucket is private. Spec 0006 built the Plan tab, the India time composition of times on the server, and the currency lock. What remains open is the screens, the order and grouping that make the next ticket findable, how uploads behave on bad signal, how bookings appear in the plan, which library signs the links, and how all this behaves before R2 even exists.

The forces: a phone in a hand at a busy counter, often with poor signal; a small group that sometimes travels separately; one developer on free tiers; Vercel functions with short time limits that must never carry file bytes; and an app whose every other feature should keep working on a machine where R2 is not set up yet. Everything is in India time by an earlier decision, which is a real limitation for trips abroad.

## Options considered

### Option 1: Per type forms, upload after save, AWS SDK v3, storage behind an interface (chosen)

Pick a type, then fill a form with only that type's fields. Save the booking, then upload each file through a signed PUT and confirm it, with per file retry. The API uses the official AWS SDK v3 S3 client and presigner against R2's S3 compatible endpoint, wrapped in a small storage module that tests can replace and that reads its configuration only when a file route runs.

**Pros**:
- A slow or failed upload never loses the typed booking.
- The SDK is what Cloudflare documents for R2, typed, with head, delete and batch delete ready.
- Bookings work before R2 is configured; route checks run without a bucket.

**Cons**:
- Two round trips per file (link, confirm) plus the upload itself.
- The SDK is a heavy dependency for four calls.

### Option 2: Upload files first, save the booking only when all files are in

Files go up as soon as they're picked; the booking saves when every upload confirms.

**Pros**:
- A booking never exists without its files.
- One "done" moment for the user.

**Cons**:
- On bad signal nothing saves at all, and the typed details are at risk if the page reloads.
- Uploaded files of an abandoned form become orphans more often.

### Option 3: aws4fetch for signing

The same flow as Option 1 with a tiny signing library on top of `fetch`.

**Pros**:
- Very small, quick cold starts.
- Runs anywhere `fetch` runs.

**Cons**:
- Each R2 call (head, delete, list and batch delete for trip cleanup) is hand written, including XML parsing.
- Fewer people to ask when something breaks.

## Rationale

Saving the booking before uploading is the decision that matters most, because the moment people add tickets is often the moment they have the worst signal (a station, a taxi). Losing a carefully typed PNR because a 4 MB photo stalled would be the failure this feature exists to prevent. Per file retry on a saved booking costs a little more code and gives a strictly better outcome.

The storage interface with lazy configuration follows from the operational reality: R2 is not set up yet, and nothing else in the app should depend on it. Reading the variables only when a file route runs means the bookings milestone can ship and be used first, and the route checks can exercise every rule with an in memory fake instead of a real bucket. The AWS SDK beat aws4fetch because the trip delete cleanup needs listing and batch deletion, which the SDK gives ready made, and because it is the path Cloudflare documents; the bundle cost lands only on the API.

Per type forms with type specific labels (Check in, Pickup, Departs) follow from how people read their own confirmations; a generic "start" and "end" makes hotels and car rentals confusing. Read only rows in Plan keep one place to edit bookings, while still putting them on the day. Keeping India time is an honest tradeoff: switching to local time zones touches the foundation specs and every time calculation, and the form says plainly which time it wants.
