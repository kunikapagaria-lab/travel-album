# 0025. Itinerary PDF

**Date**: 2026-12-19
**Status**: In Progress

## Summary

The owner of a trip can download the cleaned up itinerary as a PDF from the Share page, then send it to anyone as a file. The PDF is made on the phone from the same preview the owner has just checked, so it shows exactly what the shared page shows: the same days, entries, hide choices and costs switch. Nothing new is stored and no server route is added. The main work is a PDF library, two bundled fonts (so English and Hindi text both draw), and a share sheet so the file can go straight to WhatsApp or Mail.

## Context

Spec 0024 built the shareable link. Its Share page already holds a preview of the public itinerary, built on the server by `toPublicItinerary` from the plan, the owner's hide choices and the costs switch. That preview contains only public level fields, so it cannot carry tickets, booking references, contacts, attachments, expenses or personal photos. The scope row for feature 20 asks for the same cleaned up itinerary as a PDF, matching the page, readable on a phone and when printed, with no private data.

A link needs the other person to open a browser and trust a web address. A file can be dropped into a chat, printed, or kept offline on a trip, which is why people ask for one. The app is a mobile first installable web app (PWA), so the file has to be made and shared well from a phone, including the installed iPhone app, where print dialogs and new tabs behave poorly. Everything must stay free, with no key and no new service. People write trip names and tips in English and Hindi, so text drawing has to cope with Devanagari, which needs real letter shaping (joining letters and marks into the right shapes), not just a font that contains the glyphs.

If nothing is decided, the only way to send the plan as a file is a screenshot, and the page and any ad hoc PDF could drift apart.

## Requirements

**User stories**:
- As the trip owner, I want to download the itinerary as a PDF, so that I can send it to people as a file.
- As the trip owner, I want the PDF to match what I previewed, so that nothing hidden appears.
- As a reader, I want a PDF that reads well on a phone and prints cleanly on A4, so that I can follow the plan on the trip.
- As the trip owner, I want one tap to send it to a chat or mail, so that I do not hunt for the file.

**Acceptance criteria**:

*Getting the PDF (owner)*
- **AC-1**: The owner's Share page (`/trips/$tripId/share`) has a "Download PDF" button under the preview. Only the owner reaches this page (spec 0024 AC-7), so only the owner can make the PDF. The button works whether or not a link is published.
- **AC-2**: The PDF is built from the preview on screen, so it reflects the owner's hide choices and costs switch right now, published or not. It does not publish, update or change the share record.
- **AC-3**: When the preview has no entries the button is off with the text "Nothing to share yet".
- **AC-4**: Tapping the button shows a working state ("Making the PDF") with the button off, so a second tap cannot make a second file. A failure shows a plain message and leaves the page unchanged.

*What the PDF shows*
- **AC-5**: Page one opens with the trip name, dates, destinations and the shared place photo with its credit line. When there is no place photo (a gradient cover), the header has no picture. Then one section per trip day in order: "Day N" and the date, the day title if set, and its entries in the order the preview gives them.
- **AC-6**: An item entry shows its title, then time, category, place name and tip, as the shared page does. A booking entry shows its type, times, and from and to names only. A rough cost shows on an item only when the costs switch is on, using the trip currency. Times are in India time.
- **AC-7**: The PDF never contains tickets, booking references, seat, price, provider, notes, phone numbers, contacts, attachments, addresses or map pins, expenses, member names or emails, or any personal photo. It is built only from the public itinerary shape (`PublicItinerary`), so a field outside that shape cannot reach it.
- **AC-8**: Hidden items and hidden bookings are absent, as in the preview. The text of each entry matches the shared page for the same preview.
- **AC-9**: Every page has a footer with "Made with Trip Album", the date the file was made in India time, and "Page N of M".

*Layout*
- **AC-10**: A4 portrait, one column, text selectable. Body text is at least 10.5 pt and dark on white, so it reads on a phone without zooming and prints cleanly in black and white. A day heading never ends a page alone (it stays with its first entry), and one entry is never split across two pages.
- **AC-11**: English and Hindi text both draw correctly, with Devanagari letters joined properly. Text in another script (Tamil, Arabic, emoji and so on) is not blocked: the Share page names the affected entries before the download so the owner can edit them, and the PDF shows a plain box for each letter it cannot draw.

*Delivery and robustness*
- **AC-12**: On a device that can share files, the button opens the share sheet with the PDF. Otherwise the PDF downloads. Closing the share sheet without choosing is not an error. The file is named from the trip, for example `kerala-trip-itinerary.pdf`.
- **AC-13**: If the cover photo cannot be loaded within 6 seconds, the PDF is made without it. A failed photo never blocks the file.
- **AC-14**: The PDF code and its fonts load only when the button is tapped, so the app's first load does not get heavier. Once they have been loaded one time, the PDF can be made offline from the preview already on screen. The first time offline, the owner is told it needs a signal once.
- **AC-15**: The button is at least 44px high with a visible focus ring, and its working state and any error are announced (live region).

## Options considered

### Option 1: Build the PDF in the browser with pdfmake

The phone builds a real PDF file from the preview data. The document is described as data (headings, lists, rules for page breaks) and the library does layout, wrapping and pages. It uses fontkit for letter shaping, and the library loads only on tap.

**Pros**:
- A real file the owner can send, with selectable text.
- Reads the preview already on screen, so it cannot disagree with the page and needs no server work.
- Works offline once its code and fonts are stored.
- Handles wrapping and page breaks for us.

**Cons**:
- About 1 MB of library plus about 0.7 MB of fonts, loaded on first use.
- Does not make a tagged (screen reader structured) PDF.
- Mixed scripts need fonts chosen per run of text, which we do ourselves.

### Option 2: The browser's own print to PDF with a print stylesheet

Style the preview for print and call the browser's print dialog.

**Pros**:
- Least code, and any script the phone can draw works.

**Cons**:
- On a phone it is a print dialog, not a file you can attach.
- The installed iPhone app handles printing poorly.
- No control over file name or page breaks on every device.

### Option 3: Make the PDF on the server

A Vercel function builds the PDF and returns it.

**Pros**:
- Same output for everyone, nothing heavy on the phone.

**Cons**:
- Needs fonts and a layout engine in the function, and cold start time.
- Needs the network every time, and a new route to protect.
- The preview data is already on the phone, so the server adds cost and no new information.

### Option 4: A different browser library (@react-pdf/renderer, jsPDF or pdf-lib)

Same idea as Option 1 with another library.

**Pros**:
- React components for the layout (@react-pdf), or a smaller download (jsPDF, pdf-lib).

**Cons**:
- @react-pdf is heavier and slower on phones.
- jsPDF does not shape Devanagari well without extra work.
- pdf-lib has no text layout, so wrapping and page breaks would be hand written.

## Decision

**Chosen option**: Option 1: Build the PDF in the browser with pdfmake

The Share page builds the PDF on the phone from its preview with pdfmake and two bundled fonts, then opens the share sheet with the file or downloads it.

**Implementation skills**: none needed (no new community skill).

## Rationale

The preview already holds exactly the public, hide filtered content the PDF must show, and it is already on the owner's screen. Building from it (Option 1) keeps the page and the PDF from drifting apart and needs no new data, route or privacy check. A server PDF (Option 3) would add a function, fonts and a network need for no new information. The print route (Option 2) is the least code, but the installed iPhone app is a main target and a print dialog is not a file you can send.

Among the browser libraries, pdfmake is chosen because it lays out text, wraps lines and breaks pages for us, and its font engine shapes Devanagari, which is the language need that matters here. jsPDF and pdf-lib would leave layout or shaping to us, and @react-pdf is heavier on phones.

Costs are accepted knowingly: a lazy loaded library and fonts of about 1.7 MB in total on first use, and a PDF without screen reader tags. The spec also records one risk to settle first: that pdfmake really shapes Devanagari in a phone browser. Build step 1 proves it before anything else is built. If it fails, the fallback is Option 2, which comes back to `/architect` as a new decision.

The Share page is the only place for the button. The owner has just checked what is hidden there, and the hide choices belong to the owner (spec 0024). Putting the button on the Plan or Summary pages would let the PDF be made without that check in view.

## Feature design

**Data model sketch**: none. Nothing is stored. The PDF is built in memory from `ShareView.preview` (a `PublicItinerary`, spec 0024) and handed to the share sheet or download. No new collection, field, index or privacy map entry.

**State transitions**: the button has three states: ready, making (button off), and failed (message, then back to ready). Nothing is persisted.

**API surface**: none new. The Share page already reads `GET /api/trips/:id/share`, whose `preview` is the only data used. The PDF code makes these requests: the app's own font files under `/pdf-fonts/`, the app's own PDF library chunk, and the cover photo from its public image address (Unsplash or Wikimedia, both allow cross origin reads).

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Make PDF | Trip name, dates, destinations | `preview.trip` (spec 0024) |
| Make PDF | Cover photo | `photoUrl(preview.trip.coverPhoto.baseUrl, 1200, 1.91)` from `shared/schema/photo.ts`, fetched at tap time |
| Make PDF | Cover credit line | `preview.trip.coverPhoto.credit` (name, profile link, photo link) |
| Make PDF | Day heading and date | `preview.days[].day` and `title`, formatted by `formatDayLabel` in `shared/time.ts` |
| Make PDF | Entry text and order | `preview.days[].entries`, titled by `entryTitle` in `src/lib/share-rules.ts` |
| Make PDF | Times | `startAt` and `endAt` UTC moments through `formatTimeIst` in `shared/time.ts` (India time) |
| Make PDF | Rough cost | `entry.estimatedCost` with `preview.currency` through `formatMoney`, present in the preview only when the costs switch is on |
| Make PDF | Date made | the device clock at tap time, shown in India time (`Asia/Kolkata`) |
| Make PDF | Page numbers | the library's page count |
| Make PDF | File name | slug of `preview.trip.name`, plus `-itinerary.pdf` |
| Make PDF | Fonts | the app's own `/pdf-fonts/` files (Noto Sans and Noto Sans Devanagari) |
| Unsupported text note | Affected entries | a pure check of every shown text value against the characters the two fonts cover |
| Button state | Empty | `preview.days` has no entries (same count the page uses, `entryCount`) |

**Key invariants**:
- The PDF is built only from `PublicItinerary`. No code reads the live trip, items, bookings or any private collection to make it.
- The PDF builder is a pure function of the preview, the made date and the font choice, so the same input gives the same document.
- Making a PDF never writes to the database or the share record.
- Every text run is drawn in one of two fonts chosen by script, so no run falls back to a missing font.
- The cover photo is optional: absence or failure never changes the rest of the document.

**Security model**: The PDF is made on the owner's device from data the owner is already allowed to see, so no new access rule is needed. Only the owner reaches the Share page, and its GET route is owner only (spec 0024). The file is a copy of public level content that the owner sends on their own, so once sent it can be forwarded like the link. The PDF does not include the share link, so turning the link off does not affect a file already sent. The Share page says so. No regulated data is involved.

**Configuration required**: none. The library is a normal dependency and the fonts are packaged from open font packages (`@fontsource`) into the build, with no key or paid service.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: a preview with three days, hidden items and costs off produces a document whose text lists the shown days and entries in order, and the same text a page would show, verifies **AC-2, AC-5, AC-6, AC-8**
- Privacy: a preview built from a trip with bookings (reference, seat, price), contacts, attachments and expenses produces a document where none of those canary values appear anywhere, verifies **AC-7**
- Costs: costs off gives no amounts anywhere; costs on gives "About" amounts on items only, verifies **AC-6**
- Empty: a preview with no entries disables the button and names "Nothing to share yet", verifies **AC-3**
- Scripts: a Hindi trip name draws in the Devanagari font and an English tip in the Latin font in the same line, and text in an unsupported script lists its entries in the Share page note without blocking, verifies **AC-11**
- Layout rules: a day heading is marked to stay with its first entry and entries are marked not to split, verifies **AC-10**
- Footer: every page footer carries the made line with the India time date and "Page N of M", verifies **AC-9**
- Delivery: with file sharing available the share sheet gets a PDF file named from the trip; without it the file downloads; cancelling the sheet shows no error, verifies **AC-12**
- Cover failure: a cover photo that fails or takes more than 6 seconds gives a PDF without a picture, verifies **AC-13**
- Double tap: a second tap while making does nothing, and a failure shows a message and re enables the button, verifies **AC-4**
- Lazy load: the app's first load does not include the PDF library or fonts, verifies **AC-14**
- Phone: a real phone opens the file, text is selectable, and it prints on A4 without clipped text, verifies **AC-10, AC-12**

## Build plan

Approach: Skateboard (the project default). The first slice is the thinnest whole thing a person could use: tap Download PDF and get a plain, English only file. Cover, footer rules, Hindi and the share sheet come after.

1. [x] Add `pdfmake` and the font files. Package Noto Sans and Noto Sans Devanagari from `@fontsource` into `/pdf-fonts/` in the build (the same way the OCR files are packaged), keep the library chunk and fonts out of the precache and cache them on first use. Then prove in a small test PDF, on a real phone browser, that Latin and Devanagari both draw with correct shaping. If Devanagari does not shape, stop and return to `/architect`, satisfies **AC-11, AC-14**
2. [x] Add `src/lib/pdf-rules.ts` as pure functions with tests in `tests/pdf-rules.test.ts`: build the document from a `PublicItinerary` (header, days, entries, costs, times), file name, and the script split. Plain first slice, no cover yet, satisfies **AC-2, AC-5, AC-6, AC-7, AC-8, AC-10**
3. [x] Add `src/lib/pdf.ts` and the Download PDF button on the Share page: lazy load the library and fonts, build the file, download it, with the making state, the failure message, the empty state, the offline message and the live region announcements, satisfies **AC-1, AC-3, AC-4, AC-14, AC-15**
4. [x] Cover photo with credit line (6 second limit, skipped on failure) and the page footer with the made date and page numbers, satisfies **AC-5, AC-9, AC-13**
5. [x] The share sheet with the file when the device can share files, falling back to download, reusing the album's share or save pattern in `src/lib/album.ts`, satisfies **AC-12**
6. [x] The unsupported script note on the Share page (a pure check over the preview text, listing affected entries), satisfies **AC-11**
7. Real phone check (an Android phone and the installed iPhone app): open, select text, share to a chat, print on A4. Update the scope and note in spec 0024's follow up that this feature is built, satisfies **AC-10, AC-12**

## Consequences

**Positive**:
- A trip can be sent as a file that opens anywhere, offline, and prints cleanly.
- The PDF and the page cannot disagree, because both read the same preview.
- No server route, no data change, no new cost.
- The privacy rule is kept by construction: the PDF reads only the public shape.

**Negative / tradeoffs**:
- About 1.7 MB (library and fonts) downloads the first time someone taps the button. A first use offline fails with a message.
- The file is not tagged, so screen readers do not get a structured document.
- A file already sent cannot be taken back, and a turned off link does not affect it.
- Scripts other than English and Hindi show boxes until a font is added.
- Two fonts to keep working when the library or font packages update.

**Neutral**:
- The PDF is a frozen copy of the preview at the moment of tap and carries the date it was made.
- The PDF does not include the share link, so it works the same with or without a published link.
- A new dependency is added (`pdfmake`) and one new build step packages the fonts.

## Follow-up

- [ ] Add fonts for other scripts (Tamil, Bengali, Gujarati and so on) if people ask. Each is one more font file and one more script rule.
- [ ] A tagged, structured PDF for screen readers, if the library gains support or the need appears.
- [ ] Consider adding the share link to the PDF as an optional line, if people want readers to find the live page.
- [ ] Spec 0024's follow up refers to this feature as "spec 0020"; it means this spec, 0025 (spec 0020 is the itinerary import).
