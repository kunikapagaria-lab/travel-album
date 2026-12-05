# 0017. Album backup export

**Date**: 2026-12-02
**Status**: In Progress

## Summary

An Export button on a trip's Album page saves the whole album as a ZIP file you can open on a computer. Photos sit in one folder per trip day, with a plain text captions file, a small web page (`index.html`) you double click to browse by day, and a `manifest.json` that a future restore feature could read. Everything is built in the browser from the photos already on the phone, nothing is uploaded, and a big album is split into parts of about 500 MB so a phone never has to hold the whole thing in memory. The album also starts to say when you last exported it.

## Context

> ⚠️ Premise note: The scope calls this a "backup", but this feature can only export, not restore. The app cannot read a ZIP back in, so after a lost phone the ZIP is a keepsake you browse on a computer, not a way to get the album back into the app. You chose this on purpose, and the manifest keeps the door open for a later restore feature. Also, the photos in the album were shrunk to 2560 px when they were added (spec 0016), so the export is a copy of what the app holds, not the camera originals. The honest framing: "this saves what your album shows, so a trip is never lost".

The album lives only in the browser's own storage (spec 0016: Dexie tables `photos`, `photoFiles`, `albums` in `trip-album-device`). Browsers can clear that storage, and losing the phone loses it. Spec 0001 listed "ZIP export" as a decision for its own feature, and spec 0016 says the album has no way out until this feature exists.

The device has hard limits. A trip album is easily 300 to 1500 photos at about 1 MB each, and a phone browser cannot assume it may hold a multi gigabyte file in memory. iPhone browsers cannot write a file straight to disk while it is being built, and phones often block several downloads that start by themselves. Photos never leave the device, so the ZIP has to be made in the browser, with no server and no network.

This is a mobile first PWA built by one person at the Prototype workflow level, so a small dependency and no new infrastructure beat a clever design.

## Requirements

**User stories**:
- As a traveller, I want to save my trip album as a file, so a cleared browser or a lost phone does not lose my trip.
- As a traveller, I want to open the saved album on a computer and see the photos by day with their captions, with no special software.
- As a traveller with a big album, I want the export to work on my phone without freezing or crashing.
- As a careful person, I want the album to tell me when I last exported it.
- As a private person, I want the export to contain only my photos and captions, never ticket numbers, references or contacts.

**Acceptance criteria**:

*Starting an export*
- **AC-1**: The Album page header has an "Export" button beside "Select". It is shown only when the album has at least one photo, is hidden while Select mode is on, and is disabled while photos are being added. It works with no signal, because nothing here touches the server. It also works on a trip that is gone (spec 0016 AC-25), since that notice sits on the same Album page.
- **AC-2**: Tapping Export opens a sheet that first says what will be saved ("38 photos, about 210 MB, as 1 ZIP" or "812 photos, about 1.2 GB, as 3 ZIPs") and lists the parts. Nothing is built until you tap a part's button. The sheet says the ZIP is a copy for your computer, that the app cannot read it back in yet, and that photos are saved at the size the album holds them.
- **AC-3**: The whole album is exported, every photo on every day, including "Not on a trip day". There is no choice of photos in this feature. The Favorites chip and Select mode do not narrow the export.

*What is inside*
- **AC-4**: Each ZIP has one top folder named after the trip (AC-12 for the characters allowed). Inside it: a folder per trip day that has photos, named `Day 03 - 2026-03-12` (the day's number in the trip, then its date), plus one folder `Other photos` for photos shown under "Not on a trip day". Days with no photos get no folder. Day numbers keep the trip's real numbering, so a missing `Day 02` means no photos that day.
- **AC-5**: Each photo is a file `003_IMG_4821.jpg` in its folder: a three digit number (wider if a day has over 999 photos), an underscore, then the original file name with its extension changed to `.jpg` (as the album already does for Share). The number is the photo's place in that day in the order the album shows it (`sortKey`, spec 0016 AC-17), so sorting the folder by name gives your hand order. The file is the stored full image, copied byte for byte (JPEG, longest side up to 2560 px). Its ZIP date and time is the date taken as written in the photo (no time zone), else the time the photo was added.
- **AC-6**: Each ZIP's top folder holds the page `index.html` (named by part when there are several, AC-11), a page that opens in any browser with no internet and no scripts. It shows one section per day ("Day 3, Wed 12 Mar") and "Other photos", each a grid of that day's photos linked to the files. Under each photo it shows the caption, "Favorite" in words for a favorite, and "Attached to: <name>" when linked. Every piece of text from the album is escaped, so a caption can never run as code. The page works in light and dark (the browser's setting) and on a phone screen.
- **AC-7**: Each ZIP's top folder holds `captions.txt` (named by part when there are several), plain UTF-8 text grouped by day with the same headings as the page. Per photo it lists the file name, then indented lines `Favorite`, `Attached to: <name>` and `Caption: <text>` only when they apply. Line breaks inside a caption become spaces.
- **AC-8**: Each ZIP's top folder holds `manifest.json` (named by part when there are several), a machine readable record (Decision, Feature design) with a format name and version, the trip's name, id and dates, the part number and count, the export time, the id of the cover photo, and one entry per photo in this part with its path, id, day, taken time, added time, caption, favorite flag, size in pixels, original file name, and link (kind, id and name). It never contains booking references, ticket numbers, contacts, attachments, expenses or any other group data beyond the names in AC-9.
- **AC-9**: "Attached to" names an itinerary item or booking by its title only, taken from the trip data the app has saved (spec 0011). When the trip is gone, the data was never saved, or the title is not found, the link is left out of the pages and `captions.txt` and appears in the manifest with a null name. A booking's references, numbers, files and contacts are never exported.

*Big albums and parts*
- **AC-10**: The album is split into parts of at most about 500 MB (the total of the stored full images, plus a small allowance for the text files). Whole days stay together in one part, in trip day order with "Other photos" last. A part may leave room unused to keep a day whole. A single day over 500 MB is split by photo order across parts, and its folder name repeats in each part. An album that fits in one part exports as one ZIP with no "part" wording.
- **AC-11**: Each part is a complete ZIP that opens on its own: its own page, captions file and manifest listing only the photos in that part, under the same top folder name, so unzipping every part into one place merges them into the full album. With several parts the text files carry the part number (`index part 2.html`, `captions part 2.txt`, `manifest part 2.json`, and the same for part 1); with one part they are plain `index.html`, `captions.txt` and `manifest.json`. Parts are named `Trip name album.zip` for one part and `Trip name album part 2 of 3.zip` for several. The sheet lists each part with its days ("Days 1 to 5, 214 photos, 480 MB") and its own "Save part N" button.
- **AC-12**: Folder and file names are made safe for every computer: the characters `\ / : * ? " < > |` and control characters are removed from the trip name and original file names, spaces are tidied, the trip name is cut at 60 characters, and an empty result becomes `Trip album` or `photo`. A name never ends in a dot or space. Two photos in a day can never share a file name, because of the number in front.
- **AC-13**: Tapping "Save part N" builds only that part, reading the photos one at a time from the device (never all at once), shows progress ("Preparing part 2 of 3, 120 of 214"), and then hands the finished file to the browser as a download. A "Cancel" button stops the build and leaves nothing half saved. Only one part is built at a time; the other buttons wait.
- **AC-14**: A part whose button was already used says "Saved" with a "Save again" option, so you can retry if the browser lost the download.

*Remembering the export*
- **AC-15**: The album row remembers `lastExportedAt` (date and time on the phone's clock). It is set when every part has been handed to the browser at least once in the same sheet session, and for a one part album when that part's download starts. Closing the sheet with parts left unsaved does not set it. It never leaves the device (spec 0016 AC-22 still holds).
- **AC-16**: The storage line (spec 0016 AC-13) gains a second sentence: "Never exported", or "Last exported 3 Dec", or "Last exported 3 Dec, 12 photos added since" when photos were added after that time. Photos deleted or captions changed after an export are not counted. There are no popups and no reminders. The text uses words, not colour alone.

*Failures*
- **AC-17**: If a photo's stored image is missing or cannot be read, that photo is left out, the rest of the part is built, and the sheet says "1 photo couldn't be read and was left out" with its file name under a "Show" toggle. The part's manifest and pages do not list it. A part with a photo left out still counts as handed over for AC-15.
- **AC-18**: If the browser runs out of memory or storage while building a part, the build stops with "Not enough room to build this part on this device. Free up space or close other tabs and try again", the sheet stays open, and nothing is saved. No part is ever left half written. If the browser cannot keep data at all, the Export button is disabled with the same notice as "Add photos" (spec 0016 AC-14).
- **AC-19**: While a part is being built and downloaded, the page cannot add, move, delete or reorder photos in that album. The list of photos is read once when the sheet opens, so a photo added or removed afterwards is picked up by closing and reopening the sheet.

*Privacy and access*
- **AC-20**: Nothing in this feature sends data anywhere: no server route, no sync payload, no log, no analytics call. The export code imports nothing from the API client. It works for the signed in person, or offline with the remembered person, and only for that account's photos (spec 0016 AC-23).
- **AC-21**: The sheet and its buttons work by keyboard and at a 360px phone width, with touch targets of at least 44px. Progress is announced to screen readers ("Preparing part 2 of 3"), and a failure message is announced as an alert.

## Options considered

### Option 1: Browser built ZIP in parts of about 500 MB, with client-zip (chosen)

The browser builds each ZIP itself from the stored full images, one part at a time, using the small `client-zip` library (about 2 kB, no dependencies, no compression, takes one Blob at a time). Parts are split on whole days at about 500 MB. Each part is a complete ZIP with its own pages.

**Pros**:
- Memory use is the same on every browser, including iPhone, because a part never grows past about 500 MB.
- No server, no new service, no change to the privacy rule.
- The library is tiny and the code is a plain list of files to add.

**Cons**:
- A big album arrives as several ZIPs, which is more to save and keep together.
- Each part repeats the small text files and its own `index.html`, so you browse one part at a time unless you unzip them into one folder.
- No compression, so the ZIP is as big as the photos (they are already JPEG, so little is lost).

### Option 2: One ZIP always, streamed to disk where the browser can

Write one big ZIP straight to a chosen file when the browser supports it (desktop Chrome and Edge), else build it in memory.

**Pros**:
- One file for the whole album.
- Memory stays low on supported browsers.

**Cons**:
- The browsers most people use for this app (phones) do not support writing to disk this way, so they take the in memory path anyway and can crash on a large album.
- Two code paths to build and test.

### Option 3: One ZIP always, built in memory with a size cap

**Pros**:
- Simplest code and one file.

**Cons**:
- Albums above the cap cannot be backed up at all, which fails the point of the feature for exactly the people with the most to lose.
- Memory risk remains right under the cap on older phones.

### Option 4: A different ZIP library (fflate, zip.js or JSZip)

**Pros**:
- fflate and zip.js can compress and stream; JSZip is the best known.

**Cons**:
- All are larger than needed. JPEGs do not compress, so the extra features buy nothing here, and JSZip holds everything in memory.

## Decision

**Chosen option**: Option 1: Browser built ZIP in parts of about 500 MB, with client-zip.

Add an Export sheet to the Album page that plans the album into parts and builds one part at a time as a ZIP of day folders plus `index.html`, `captions.txt` and `manifest.json`, and remember the last export on the album row. No server code is written.

### Decisions made in this spec (pick, why, runner up)

- **Library: `client-zip`.** Why: tiny, takes Blobs lazily, and makes a ZIP with no compression, which suits JPEG. Parts stay far below the 4 GB limit that matters for older ZIP files. Runner up: fflate, if compressed text files ever matter. You chose this. Versions and API are from my knowledge and should be checked when installing.
- **Parts of about 500 MB, whole days together.** Why: the same memory limit on every phone, and a day is a natural unit to read. Runner up: one ZIP with a cap. You chose this.
- **Each part is self contained** (own pages, captions and manifest, same top folder). Why: any single part is useful on its own, and unzipping every part into the same place merges them cleanly. To avoid one part's text files replacing another's, an album with several parts names them `index part 1.html`, `captions part 1.txt` and `manifest part 1.json` (and so on for each part); a one part album uses plain `index.html`, `captions.txt` and `manifest.json`. Runner up: a separate index ZIP.
- **Folder layout and file names** as in AC-4 and AC-5, with the number kept for hand order and the original name kept to recognise the photo. You chose this. Runner up: numbers only.
- **Day folder name `Day 03 - 2026-03-12`.** Why: sorts in trip order, shows the date, and has no characters Windows refuses. Runner up: `Day 3, Wed 12 Mar`, which contains a comma and sorts badly.
- **Copy the stored JPEG as is.** Why: no re encoding, so no quality loss and no time spent. The photo in the file has no date in its own data (the canvas step dropped it), so the date goes in the ZIP entry and the manifest. Runner up: rebuild the date into the JPEG, which needs a new library.
- **`index.html` has no JavaScript and no outside links.** Why: it opens anywhere and cannot run injected text. Runner up: an interactive viewer, which adds code to maintain.
- **Photos in the page use the full image with lazy loading, not thumbnails.** Why: thumbnails would double the ZIP's file count for little gain. Runner up: include the 480 px thumbnails in a hidden folder.
- **`captions.txt` over CSV.** Why: any editor opens it and accents never garble. You chose this. Runner up: CSV.
- **`manifest.json` is for a later restore.** It carries ids and sort keys so a future "Restore from ZIP" feature can match photos without guessing. Why: you chose export only now, but the format is the part that is expensive to change later. Runner up: no manifest.
- **Linked names: titles only, from saved trip data.** You chose this. Why: shows the context of a photo without carrying any private booking data.
- **Size planning uses the stored `size` of each full image,** read in small chunks of 50 photos with the image data dropped straight away. Why: the planner must know the sizes before building anything. Runner up: add a size column to `photos`, which needs a new database version.
- **Handing over the file.** The finished ZIP is a Blob; the page creates a temporary link and starts a download with an `<a download>` element, and releases the link about a minute later. Why: works on every browser including iPhone, no permission prompt. Runner up: the Web Share sheet, which not every browser can share large files through.
- **One part at a time.** Why: phones block several automatic downloads, and building two parts at once doubles memory. You chose this.
- **`lastExportedAt` is a plain extra field on the existing `albums` row.** Why: it is not indexed, so no new database version is needed. `ensureAlbum` must carry it over, because it rewrites the whole row (Feature design, invariants). Runner up: a separate `exports` table.
- **No export for a chosen set of photos, no restore, no entry points beyond the Album page.** You chose these. Spec 0016's note to add Export to the "trip gone" notice and the `/albums` menu is not followed: the "trip gone" notice is on the Album page, which already has the button, and the `/albums` menu gets nothing.
- **Build approach.** The project default is Skateboard, so slice one is a small album you can export end to end as one ZIP, then parts, progress and failures, then the "last exported" line.

## Rationale

The one thing this feature must do is get a photo out of a browser that may clear it. The album lives in one place, on a device that varies from a new laptop to an older iPhone, so the safest design is the one with the smallest, most predictable memory use on the weakest device. That points to a plan that never builds more than about 500 MB at a time, which is why parts beat one big ZIP even though one file is nicer. Browsers that can stream to disk are the minority for this app's users, and a design that only works there fails the people it is for.

Photos are already JPEG, so compression would cost time and save almost nothing; that is why the smallest library is enough. The text files (pages, captions, manifest) are small, and each part repeats them so any one part can be opened without the others.

You asked for a backup, and this builds an export. The manifest and the fixed layout are there so that a restore feature can be added later without changing the files you already saved. You chose to keep the reminder light (a line in the storage line, no popups), so the app records the last export and shows it, and leaves the decision to you.

## Feature design

**Data model sketch**:
- No new tables and no new database version. One optional field is added to the existing `Album` (spec 0016, `albums` table, key `[userId+tripId]`):

| Field | Type | Rule |
|---|---|---|
| `lastExportedAt` | ISO date and time string, or null/absent | Not indexed. Absent on rows made before this feature, which reads as "never exported". Set by the export (AC-15), preserved by `ensureAlbum`, cleared with the album. |

- A transient export plan (never stored), built when the sheet opens:
  - `Part { number, of, photoIds[], days[], bytes }`, where `photoIds` are in folder and number order.
- Files inside a ZIP (all built from the plan and the stored rows):

```
<Trip name>/
  index.html            (index part 1.html, index part 2.html, ... when there are several parts)
  captions.txt          (captions part 1.txt, ... likewise)
  manifest.json         (manifest part 1.json, ... likewise)
  Day 01 - 2026-03-10/001_IMG_0001.jpg
  Day 03 - 2026-03-12/001_IMG_4821.jpg
  Other photos/001_DSC_0099.jpg
```

- `manifest.json` shape (version 1):

```
{
  "format": "trip-album-export",
  "version": 1,
  "exportedAt": "2026-12-02T10:15:00.000Z",
  "trip": { "id": "...", "name": "...", "startDay": "2026-03-10", "endDay": "2026-03-20" },
  "part": { "number": 1, "of": 3 },
  "coverPhotoId": "..." | null,
  "photos": [
    { "path": "Day 03 - 2026-03-12/001_IMG_4821.jpg", "id": "...", "day": "2026-03-12" | null,
      "dayNumber": 3 | null, "takenAt": "2026-03-12T14:05:33" | null, "addedAt": "...",
      "caption": "", "favorite": false, "width": 1920, "height": 2560, "sortKey": 1710252333000,
      "originalName": "IMG_4821.HEIC",
      "link": { "kind": "item" | "booking", "id": "...", "name": "Louvre visit" | null } | null }
  ]
}
```

**State transitions** (the export sheet):
- `closed → planning` (sheet opens, photos and sizes read) `→ ready` (parts listed) `→ building(n)` (one part) `→ ready` (that part marked Saved) … `→ done` (all parts saved at least once, `lastExportedAt` set). `building` can go to `ready` by Cancel or by failure with a message. Closing the sheet from any state discards the plan.

**API surface**: none. All of it is browser code. The modules:

| Unit | Where | Purpose |
|---|---|---|
| Pure rules | `src/lib/export-rules.ts` | Safe names (AC-12), day folder and file names (AC-4, AC-5), the part plan (AC-10), and the text of `index.html`, `captions.txt` and `manifest.json` (AC-6 to AC-9). No browser APIs, so it is testable. |
| Runner | `src/lib/album-export.ts` | Reads photos and images from `deviceDb()`, builds a part with `client-zip`, starts the download, sets `lastExportedAt`. |
| Sheet | `src/components/export-parts.tsx` | The Export sheet UI (AC-2, AC-11, AC-13, AC-14, AC-17, AC-18, AC-21). |
| Page | `src/routes/_app/trips/$tripId/album.tsx` | The Export button (AC-1) and the storage line text (AC-16). |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Plan parts | Photos of the album, in order | `deviceDb().photos` for `[userId, tripId]`, ordered by `groupSections` and `comparePhotos` (spec 0016 `album-rules.ts`) |
| Plan parts | Size of each photo's image | `PhotoFile.size` from `photoFiles` (spec 0016) |
| Plan parts | Day number and day folder | The photo's `day` and the album's `startDay`: number is the day's index from `startDay` (`dayRange` in `shared/time.ts`). A `day` outside `startDay..endDay`, or null, goes to "Other photos" |
| Plan parts | Trip name, dates, cover | The `albums` row (`tripName`, `startDay`, `endDay`, `coverPhotoId`), which is kept even when the trip is gone |
| Build part | The image bytes | `PhotoFile.blob`, read one photo at a time by `getFull` |
| Build part | ZIP entry date | `AlbumPhoto.takenAt` read as local wall time, else `addedAt` |
| Build part | "Attached to" name | A name lookup by `itemId` or `bookingId`, passed in by the Album page from the trip data it already shows (saved trip data, spec 0011). Empty when the trip is gone or the data is missing, which gives a null name |
| Build part | File name for each photo | Position in the day (planner) plus `jpgName(fileName)` from spec 0016, made safe by AC-12 |
| Build part | Export time and part numbers | The phone's clock (`new Date().toISOString()`) and the plan |
| Storage line | "Last exported 3 Dec" | `albums.lastExportedAt`, shown in the phone's locale, with the year only when it is not this year |
| Storage line | "N photos added since" | Count of `photos` with `addedAt` later than `lastExportedAt` (ISO strings compare in order) |

**Key invariants**:
- A part is built by reading one image at a time; no step holds the images of a whole part in memory except the ZIP being assembled.
- A ZIP is either handed to the browser whole or not at all; a failed or cancelled build leaves no file and no state change.
- `lastExportedAt` is only written after all parts were handed over (AC-15), and `ensureAlbum` must copy it from the existing row (it rewrites the whole row), or every refresh of the trip name would erase it.
- Every file path in a ZIP is unique, and every character in it is safe on Windows, macOS and Linux (AC-12).
- Nothing exported contains group data beyond item or booking titles: no booking reference, number, file, contact or expense.
- All album text written into `index.html` is escaped for HTML text and attribute positions; links are percent encoded per path segment.

**Security model**:
- Only the signed in account, or the remembered person offline, can export, and only their own photos (spec 0016 AC-23). There is no server, so no access control to write.
- The ZIP is a file you choose to save; once saved it is outside the app's control. The sheet says so in one line.
- The pages hold no scripts and load nothing from outside. The only risk is HTML injection through captions or names, handled by escaping (invariant above).
- Not regulated data. No compliance scope.

**Configuration required**:
- None. New dependency: `client-zip` (a package, not a service or credential).

**Critical test scenarios** (each maps to an acceptance criterion in Requirements):
- Happy path: an album of 5 photos on 2 days and 1 undated photo exports as one ZIP with `Day 01 - ...`, `Day 03 - ...` and `Other photos` folders, correct numbering, the three text files, and `lastExportedAt` set, verifies **AC-1, AC-4, AC-5, AC-6, AC-7, AC-8, AC-15**.
- Part planning: a plan with days of 300, 250 and 400 MB gives parts of whole days within 500 MB, a day of 700 MB splits across two parts with the same folder name, and a small album gives one part with no "part" wording, verifies **AC-10, AC-11**.
- Names: a trip named `Rome: "Summer" 2026?` and a photo named `a/b:c.HEIC` give safe names, never collide, and day 1000 pads wider, verifies **AC-5, AC-12**.
- Escaping: a caption of `<script>alert(1)</script> & "quotes"` appears escaped in the page and as plain text in `captions.txt`, and the manifest stays valid JSON, verifies **AC-6, AC-7, AC-8**.
- Privacy: an item link gives only its title; with the trip gone the name is null and the page and captions leave it out; no booking reference or number appears anywhere, verifies **AC-8, AC-9**.
- Failure: a photo with a missing image is left out, named in the summary, and the others still export; a build that fails halfway offers no download and leaves `lastExportedAt` unchanged; Cancel does the same, verifies **AC-13, AC-17, AC-18**.
- Last exported: exporting a 2 part album sets `lastExportedAt` only after both parts are handed over, `ensureAlbum` keeps it, and the storage line reads "Last exported 3 Dec, 2 photos added since" after two photos are added, verifies **AC-15, AC-16**.
- Offline and account: the export runs with no network, and a second account on the same phone cannot export the first account's album, verifies **AC-20**.

## Build plan

Ordered by Skateboard: first a small album exports end to end as one ZIP, then parts and failure handling, then the memory of the last export.

1. Install `client-zip`. Write the pure rules in `src/lib/export-rules.ts` (safe names, day folders, file names, one part plan, and the text builders for `index.html`, `captions.txt` and `manifest.json`) with tests in `tests/export-rules.test.ts`, satisfies **AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-12**.
2. Write the runner `src/lib/album-export.ts` that builds one ZIP for an album of one part and starts the download, and the Export button plus a minimal sheet on the Album page (one part, "Save" button, progress, Cancel), satisfies **AC-1, AC-2, AC-3, AC-13, AC-20**. This is the first usable slice: a small album can be exported and opened on a computer.
3. Add the part planner, the parts list in the sheet with a button per part, "Saved" and "Save again", and the part file names, satisfies **AC-10, AC-11, AC-14**.
4. Add failure handling: a photo that cannot be read, a build that runs out of room, the disabled Export when the browser cannot keep data, no changes to the album while building, satisfies **AC-17, AC-18, AC-19**.
5. Add `lastExportedAt` to the `Album` type, set it when the last part is handed over, make `ensureAlbum` keep it, and add the sentence to the storage line, satisfies **AC-15, AC-16**.
6. Check the sheet and button at 360px, by keyboard, with screen reader announcements, and test on a real phone with a large album (about 1 GB) in a browser on the phone, satisfies **AC-21** and the memory goal of **AC-10, AC-13**.
7. Add tests for the rest: the runner with a fake database, the last exported line, and the privacy and account scenarios, satisfies **AC-15, AC-16, AC-17, AC-20**.

## Consequences

**Positive**:
- The album finally has a way out, which spec 0016 named as its biggest risk.
- The same predictable memory use on every phone, with one small dependency and no server.
- The files open anywhere with no software, and the manifest means a later restore does not have to guess.
- The storage line gives a gentle prompt to export without any nagging.

**Negative / tradeoffs**:
- This is an export, not a restore. After a lost phone the photos come back as files, not as an album in the app.
- Large albums come as several ZIPs, with a tap for each part, and a part can leave room unused.
- The export holds the 2560 px copies, not the originals.
- With several parts the text files carry the part number, so there is no single page for the whole album.
- "Last exported" only means "handed to the browser". If the browser lost the download, the app cannot tell.
- Photos deleted or captions edited after an export are not counted in "added since".
- The 500 MB part size is a judgement, not a measured limit; the real phone test (build step 6) may lower it.

**Neutral**:
- `lastExportedAt` is a new optional field on a Dexie row, with no database version change.
- Spec 0016's follow-up to add Export to the "trip gone" notice and the `/albums` menu is replaced by this spec's choice (Album page only).

## Follow-up

- [ ] Build step 6 needs a real phone and a large album. Record the biggest part size that works and lower the 500 MB figure if it does not.
- [ ] A "Restore from ZIP" feature is the natural next step and would read `manifest.json` (a new feature in the scope, not planned now).
- [ ] If you later want a backup reminder, or Export on the `/albums` menu and the "trip gone" notice itself, add it as its own small feature. `lastExportedAt` is already there to drive it.
- [ ] Update spec 0016's follow-up lines (AC-25 and the last checklist item) to point at this spec, when this feature is built.
- [ ] Check the current `client-zip` version and API at install time, since this spec was written from memory.
