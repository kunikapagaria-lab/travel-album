# Phone and laptop checklist

Run these by hand on real devices. Each step says what to do, what you should see, and which spec rule it proves. Tick a box when it works. If something is off, write what you saw next to the step and send it back, and we fix it from there.

## Before you start

- Use the live app at https://travel-album-phi.vercel.app, signed in with the same account on every device.
- Devices you need: two phones (one iPhone and one Android is best, but any two work) and one laptop with a window wider than 1024px.
- For a faster test of the latest code on one phone, run `pnpm build`, then `pnpm preview --host`, and open the address it prints. Dev mode is much slower and not a fair test.
- Make a test trip with a few days, some items, a booking and a couple of expenses. Use fake data, not a real ticket.
- Keep about 10 test photos ready on phone A (some hearted later), and 1 or 2 on phone B.

---

## A. Album photo sync, two phones (spec 0022)

Phone A and phone B, same account, both online.

- [ ] **Add and see it elsewhere.** On A, open the trip Album and add 3 photos. They show at once. Wait a few seconds. Open the album on B. The same 3 photos appear with their previews. → AC-1, AC-2, AC-8
- [ ] **Backed up label.** On A, open a photo. It says "Backed up" (or "Waiting to upload" for a moment first). → AC-3
- [ ] **Full image on demand.** On B, open one photo. The full size picture loads. Turn on airplane mode on B, close and reopen the same photo. It still opens. → AC-7
- [ ] **Edits follow.** On A, change a caption, tap the heart, move a photo to another day. On B, reopen the album. All three changes show. → AC-5
- [ ] **Delete follows.** On A, delete one photo. The confirm says "Delete this photo? It will be removed from all your devices and can't be brought back." Confirm. On B, it disappears after a refresh. → AC-6
- [ ] **Offline add.** Put A in airplane mode. Add 2 photos. They show at once and the footer says "2 waiting to upload". Turn the network back on. The footer clears and B shows them. → AC-2, AC-3
- [ ] **Same photo on both phones.** Add the very same file on A and on B. After sync there is only one copy on each phone. → AC-9
- [ ] **Companions cannot see photos.** Sign in as a companion on the trip (or ask one). Their Album shows none of your photos. → AC-16

### Album cover across phones

- [ ] **Set a cover.** On A, open a photo, tap "Use as album cover". On B, after reopening the album, the album cover is that photo and the trip cover on the Trips screen is the same picture. → AC-21, AC-23
- [ ] **Change the cover.** On A, choose a different photo as the cover. B follows. Only one photo is marked "Album cover". → AC-22
- [ ] **Remove the cover.** On A, tap "Remove album cover". B clears the album cover and the trip cover copied from it. → AC-25
- [ ] **Delete the cover photo.** Set a cover on A, then delete that photo. B clears the cover. → AC-25
- [ ] **Offline cover.** Put A in airplane mode, set a cover, and see it change at once. Turn the network on. B gets it after a refresh, and a refresh on A in between did not undo it. → AC-27
- [ ] **Older cover loses.** On B, set a different trip cover through Trip details ("Use my own photo"). Then, on A, pick an album cover that was chosen earlier than B's. B keeps its own newer cover. (Hard to time, skip if unsure.) → AC-24

### Space and limits

- [ ] **Footer line.** The album footer shows the plain photo count while you are under 80% of the 3 GB. → AC-12
- [ ] You cannot easily fill 3 GB by hand, so the warning and the blocked Add button are covered by the automatic route checks (`pnpm check:photos`) and the unit tests. Skip unless you want to test with a small account limit.

---

## B. Album backup export (spec 0017)

On your biggest album, ideally 300 or more photos, on the phone.

- [ ] **Button.** Export shows beside Select only when the album has photos. It is hidden in Select mode. → AC-1
- [ ] **Sheet.** Tap Export. The sheet says how many photos, about how many MB, and how many ZIPs. Nothing is built yet. → AC-2
- [ ] **Save a part.** Tap the first part's button. You see progress like "Preparing part 1 of 3, 120 of 214", then the file downloads. The phone stays responsive. → AC-13
- [ ] **Saved and again.** That part now says "Saved" with "Save again". → AC-14
- [ ] **Cancel.** Start a part and tap Cancel. Nothing is left half saved. → AC-13
- [ ] **Open it on a computer.** Unzip. You see a trip folder, a folder per day named like `Day 03 - 2026-03-12`, photos named like `003_IMG_4821.jpg`, plus `index.html`, `captions.txt` and `manifest.json`. `index.html` opens with no internet and shows the photos and captions. → AC-4 to AC-8
- [ ] **Several parts.** For a multi part export, unzip every part into one place. They merge into the full album. → AC-10, AC-11
- [ ] **Last exported line.** After saving all parts, the storage line says "Last exported" with today's date. Add a photo and it says how many were added since. → AC-15, AC-16
- [ ] **Offline.** In airplane mode, export still works. → AC-1, AC-20
- [ ] **Photos from another phone.** On phone B (where full images were never opened), export. The sheet fetches the missing full images first, with progress, or lists any left out. → spec 0022 AC-20
- [ ] **Narrow phone.** At 360px wide, all buttons are easy to tap. → AC-21

---

## C. Completed trip summary (spec 0023)

Use a trip whose last day is in the past, or end a trip early from Settings.

- [ ] **Opens on Summary.** Opening the trip lands on Summary. The tabs are Summary, Album, Itinerary. → AC-1, AC-2
- [ ] **Header.** Trip name, dates, cover, and "N days". → AC-5
- [ ] **Numbers.** Days, different places, bookings, companions. A tile with 0 is left out, except days and companions. → AC-6, AC-7
- [ ] **Who's going.** Every companion by name, with "(you)" on you. → AC-8
- [ ] **Your photos.** Up to 6 hearted photos in album order. Tap one and the album viewer opens on it. With no hearts but a cover, it shows the cover. → AC-9
- [ ] **Money.** Total spent, categories largest first, "Ravi pays Asha ₹1,200" style lines, or "All settled up". A trip with no expenses has no Money box at all. → AC-10, AC-11
- [ ] **Early end.** A trip ended by hand shows "You ended this trip early." with a link to Settings. → AC-4
- [ ] **Offline.** In airplane mode the page shows what is saved, with no spinner or error. → AC-14
- [ ] **No flash.** Parts do not flash empty and then fill. → AC-15
- [ ] **Look.** 360px wide, light and dark, links easy to tap with a visible focus ring. → AC-17

---

## D. Itinerary PDF (spec 0025)

As the trip owner, open the trip, then Share.

- [ ] **Button.** "Download PDF" sits under the preview. With an empty preview it says "Nothing to share yet" and is off. → AC-1, AC-3
- [ ] **Working state.** Tap it. It shows "Making the PDF" and cannot be tapped twice. → AC-4
- [ ] **Phone share sheet.** On a phone the share sheet opens with the file. Close it without choosing, and no error shows. On a laptop it downloads instead. The file is named like `kerala-trip-itinerary.pdf`. → AC-12
- [ ] **Content.** Open the PDF. Page one has the trip name, dates, destinations and the place photo with its credit. Then one section per day. Each page has a footer with "Made with Trip Album", today's date and "Page N of M". → AC-5, AC-9
- [ ] **Nothing private.** No ticket numbers, references, seats, prices, phone numbers, addresses or expenses appear. A cost shows only when the costs switch is on. → AC-6, AC-7
- [ ] **Hide choices.** Hide an item in the preview, make the PDF again, and it is gone. → AC-2, AC-8
- [ ] **Hindi.** Add an item with Hindi text. It draws with letters joined correctly. → AC-11
- [ ] **Other scripts.** Add an item with Tamil or an emoji. The Share page warns which entries are affected before the download. → AC-11
- [ ] **Reading.** Text is easy to read on a phone without zooming. No entry is cut across two pages, and a day heading is never alone at the page bottom. → AC-10
- [ ] **Offline.** Open the PDF once, then try again in airplane mode. It works. On a phone that never made one, offline says it needs a signal once. → AC-14

---

## E. Navigation on phone and laptop (spec 0018)

The live app has five trip tabs: Plan, Tickets, Prep, Money, Album. See the note on spec 0018.

### On a phone

- [ ] **Pill bar.** The five tabs fit a 360px phone with nothing clipped. Only the active tab shows its label. → AC-2
- [ ] **Prep.** Packing, then To do, on one page. Opening `/trips/<id>/prep#todos` scrolls to To do. → AC-4, AC-5
- [ ] **Settings.** The dots button ("Trip menu") has Trip settings, Invite people and Mute reminders. On Settings no tab is highlighted. → AC-3, AC-8, AC-9
- [ ] **Old links.** `/more`, `/budget`, `/packing` and `/todos` still land on the right screen. → AC-18
- [ ] **Switch.** The Trips and Albums switch works from either page. → AC-10, AC-11
- [ ] **Keyboard.** When the keyboard opens, the pill bar hides and does not cover the input. → AC-21

### On a laptop (window wider than 1024px)

- [ ] **Sidebar.** A left sidebar shows the app name, Trips, Albums, New trip and the account menu. Inside a trip it also lists the trip tabs. → AC-12
- [ ] **No pill bar.** The pill bar is gone, and Tab key never lands on it. → AC-13
- [ ] **Column.** The page column is centred in the space right of the sidebar. It is narrow inside a trip and wider on Trips and Albums. → AC-14
- [ ] **Account menu once.** It shows in the sidebar only, not twice. The bell and theme toggle stay in the header. → AC-15
- [ ] **Full screen pages.** No sidebar on New trip, the Albums wheel view, sign in, sign up or the invite page. → AC-16
- [ ] **Toasts.** A toast sits at the normal bottom offset, not floating high. → AC-17
- [ ] **Offline.** In airplane mode the sidebar still shows the trip name and dates. → AC-19
- [ ] **Keyboard.** Every nav item works with Tab and Enter, shows a focus ring, and the current page is clearly marked. → AC-20

## Ticket files offline (spec 0029)

One phone, a test booking, and a small PDF or screenshot (fake data).

- [ ] **Add offline.** Airplane mode on. Open the booking, tap Add files, pick a file. It shows "Waiting for a signal" and the top pill says "1 file waiting". Tapping its name opens it.
- [ ] **Survives a reload.** Close the app fully and open it again (still offline). The file is still there.
- [ ] **Uploads by itself.** Turn airplane mode off. The file moves to uploading, then becomes a normal file, and a second phone sees it after a refresh.
- [ ] **New booking offline.** Offline, create a booking with a file attached. Back online, the booking appears first, then the file, with no error.
- [ ] **Remove before upload.** Offline, add a file and tap its X. It is gone and the pill clears.
- [ ] **Sign out warning.** With a file waiting, Sign out says it "hasn't reached the server yet and will be lost".

---

## When you are done

Send back every unticked step with a few words on what you saw. Fix those first. When all boxes are ticked, features 17, 18, 20, 22 and 23 can be marked fully checked in the scope.
