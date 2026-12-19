# Scope: Trip Album

A personal trip app (web app you can install on your phone) that follows a trip from start to finish. You plan it with your companions, use it as a live helper during the trip, and once it's over it turns into your own photo album plus a cleaned up itinerary you can share.

**Build approach:** Skateboard (ship the smallest trip planner a group would actually use, then grow it release by release).
**Workflow:** Prototype (just `/develop`, then your own eye; nothing runs after it by default). This is the default level of checking for the whole project. `/architect` is the recommended first stop for a feature with a real decision, but you can skip it when you already know how to build it. Any feature can carry its own tag (e.g. `· Alpha`) to get more or less checking.

_These are recommendations to keep your build orderly, not requirements. Skip anything that does not fit: if you already know how to build a feature, use `/develop` and skip `/architect`. You decide when a feature is `done`._

**Settled product decisions** (so later steps don't ask again):
- Web app plus PWA (installable on your phone). Mobile first, works on desktop too.
- Planning and the live trip are shared with your group. The album is personal to each person.
- Trip plan data lives online so the group stays in sync. Album photos are kept on your phone first and backed up to your own account, private to you (spec 0022). (Place photos for trip covers come from Unsplash; your own photos still never leave your device. See spec 0008.)
- Tickets can be read from a PDF or a photo on the phone, and filled in by hand.
- One currency per trip, English only. Light and dark theme.
- Personal project, no money making, no deadline.
- Every piece of data has a privacy level: **private** (only you), **group** (trip companions), **public** (the shared itinerary). The shared itinerary never includes tickets, booking references, phone numbers, contacts, attachments, or expenses.

## At a glance

| # | Feature | Phase | Status |
|---|---------|-------|--------|
| 1 | Stack & architecture | Foundation | in-progress |
| 2 | Coding standards & tooling | Foundation | planned |
| 3 | Data model & privacy levels | Foundation | done |
| 4 | Design system & UI foundation | Foundation | done |
| 5 | Sign in & accounts | Release 1 | done |
| 6 | Trips & companions | Release 1 | done |
| 7 | Day by day itinerary | Release 1 | done |
| 8 | Bookings & tickets | Release 1 | done |
| 9 | Trip contacts | Release 1 | done |
| 10 | Today view & trip stages | Release 1 | done |
| 11 | Install & offline use | Release 2 | done |
| 12 | Reminders & notifications | Release 3 | done |
| 13 | Packing checklist | Release 4 | done |
| 14 | To do list | Release 4 | done |
| 15 | Budget & expenses | Release 5 | done |
| 16 | Trip album on your device | Release 6 | done |
| 17 | Album backup export | Release 6 | done |
| 18 | Completed trip summary | Release 6 | done |
| 19 | Shareable itinerary link | Release 7 | done |
| 20 | Itinerary PDF | Release 7 | done |
| 21 | Trip home redesign | Release 1 | done |
| 22 | Navigation redesign | Release 1 | done |
| 23 | Album photo sync | Release 6 | in-progress |

## Foundations

### 1. Stack & architecture · in-progress
Pick the tools for the web app, the installable phone app (PWA), the online database and sync for group data, push notifications, and on device photo storage, then set up a project that runs.
**Done when:** the choices are written in a spec, and the empty project starts locally, builds, and can be installed on a phone.
- [x] Decide the stack (spec): `/architect stack & architecture`
- [x] Scaffold from the decision: `/develop stack & architecture`
Spec [0001](../specs/0001-stack-architecture/index.md) · code in `src/`, `server/`, `api/`, `shared/`

### 2. Coding standards & tooling
Record the conventions and tools from the real project, then install lint, formatting, and pre commit checks.
**Done when:** root `AGENTS.md` matches the real stack, and lint and format run clean.
- [ ] Capture conventions and tooling choices: `/audit`

### 3. Data model & privacy levels · done
The core records every feature builds on: users, trips, trip members, days, itinerary items, bookings, attachments, contacts, checklists, to dos, budget, expenses and splits, plus the on device photo records. Each field carries its privacy level (private, group, public).
**Done when:** every later release fits without a breaking change, a companion can only see trips they belong to, and the public itinerary can be built from public fields alone.
- [x] Design it (spec): `/architect data model & privacy levels`
- [x] Build it: `/develop data model & privacy levels`
  - [x] Shared primitives, trip schema, membership check and scoped access (AC-1 to AC-4, AC-10)
  - [x] Membership changes: invite join, leave, remove, hand over (AC-11, AC-12)
  - [x] Item, booking, attachment and contact schemas, date changes, trip delete cascade (AC-1, AC-6, AC-7)
  - [x] Public itinerary projection, indexes, tests and checks (AC-5, AC-8, AC-9)
Spec [0002](../specs/0002-data-model-privacy/index.md) · code in `shared/`, `server/`, `scripts/`, `tests/`

### 4. Design system & UI foundation · done
Visual style, mobile first layout, light and dark theme, and base components so every screen feels the same.
**Done when:** `design.md` covers type, color (both themes), spacing and components, and the base components work by touch and keyboard.
- [x] Design it (spec): `/architect design system & UI foundation`
- [x] Build it: `/develop design system & UI foundation`
  - [x] Tokens, fonts and light and dark theme switching, with the `/dev/ui` showcase started (AC-2, AC-3, AC-4, AC-13, AC-14)
  - [x] Core controls, containers, sheets, dialogs, toasts and states (AC-5, AC-6, AC-7, AC-15, AC-16)
  - [x] Cover presets, icon registry and the pill bar shell (AC-8, AC-9, AC-10, AC-11)
  - [x] Travel pieces, welcome screen and `design.md` (AC-1, AC-5, AC-12)
Spec [0003](../specs/0003-design-system-ui-foundation/index.md) · code in `src/components/`, `src/lib/`, `src/index.css`, `design.md`

## Release 1: Plan a trip together and use it on the road

The smallest app a group would actually use: sign in, make a trip, invite friends, plan the days together, keep tickets and numbers handy, and see what's next while travelling.

### 5. Sign in & accounts · done
Create an account and sign in, so trips belong to real people and companions can be invited.
**Done when:** you can sign up, sign in, stay signed in on your phone, and sign out.
- [x] Design it (spec): `/architect sign in & accounts`
- [x] Build it: `/develop sign in & accounts`
  - [x] Better Auth on the API, session check, guarded API routes and indexes (AC-1, AC-8, AC-11, AC-15)
  - [x] Guard route, safe redirects, sign up and sign in pages wired from welcome (AC-1, AC-2, AC-3, AC-4, AC-6, AC-7, AC-12, AC-13, AC-14)
  - [x] Account menu with sign out, and the offline remembered person (AC-9, AC-10)
  - [x] Continue with Google when keys are set (AC-5)
Spec [0004](../specs/0004-sign-in-accounts/index.md) · code in `server/auth.ts`, `server/session.ts`, `server/guard.ts`, `src/lib/session.ts`, `src/routes/_app.tsx`, `src/routes/sign-in.tsx`, `src/routes/sign-up.tsx`, `src/components/account-menu.tsx`

### 6. Trips & companions · done
Create a trip (name, places, dates, cover) and invite companions with a link. Owner and editor roles.
**Done when:** you can create, edit, and delete a trip, a friend can join through an invite link, both see the same trip, and the owner can remove a member.
- [x] Design it (spec): `/architect trips & companions`
- [x] Build it: `/develop trips & companions`
  - [x] Trips list, create sheet and the trip page with hero and pill bar (AC-1, AC-2, AC-3, AC-4, AC-15)
  - [x] Invite link, public preview and joining (AC-7, AC-8, AC-9)
  - [x] Edit details with the shift or keep date question (AC-5, AC-6)
  - [x] Members: remove, make owner, leave, reset link, and delete with type to confirm (AC-10, AC-11, AC-12)
  - [x] Lost access, offline saves and tests (AC-13, AC-14, AC-15)
Spec [0005](../specs/0005-trips-companions/index.md) · code in `server/routes/trips.ts`, `server/routes/invites.ts`, `server/trips/trips.ts`, `server/domain/trip-view.ts`, `shared/schema/trip-api.ts`, `src/lib/trips.ts`, `src/routes/_app/index.tsx`, `src/routes/_app/trips/`, `src/routes/join.$token.tsx`

### 7. Day by day itinerary · done
The heart of planning: each day of the trip holds ordered items (activity, meal, stay, transfer) with time, place, notes, and category. Anyone in the group can edit.
**Done when:** days come from the trip dates, items can be added, edited, reordered, and deleted, a place opens in the phone's maps app, and a companion sees changes after refreshing.
- [x] Design it (spec): `/architect day by day itinerary`
- [x] Build it: `/develop day by day itinerary`
  - [x] Days and items: add, edit, delete with Undo, open a place in Maps (AC-1, AC-2, AC-3, AC-4, AC-5, AC-7, AC-11, AC-12, AC-13, AC-15, AC-16)
  - [x] Drag to reorder untimed items within a day (AC-6)
  - [x] Day titles and notes, new categories, trip currency (AC-8, AC-9, AC-10)
  - [x] Edit clash handling and tests (AC-14)
Spec [0006](../specs/0006-day-by-day-itinerary/index.md) · code in `shared/schema/item-api.ts`, `shared/place.ts`, `server/domain/items.ts`, `server/items/items.ts`, `server/routes/plan.ts`, `src/lib/items.ts`, `src/lib/plan.ts`, `src/components/item-sheet.tsx`, `src/components/day-sheet.tsx`, `src/components/plan-day.tsx`, `src/components/day-chips.tsx`, `src/routes/_app/trips/$tripId/plan.tsx`, `tests/items.test.ts`, `scripts/check-items.ts`

### 8. Bookings & tickets · done
Enter flights, trains, buses, hotels, car rentals, and event tickets by hand, with PNR or booking reference, seat, terminal, and times, plus PDF or image attachments. Each booking also shows in the itinerary at its time.
**Done when:** you can add each booking type with its fields and attachments, open an attachment on your phone, and see the booking in the right day's timeline. Bookings are visible to the group only, never public.
- [x] Design it (spec): `/architect bookings & tickets`
- [x] Build it: `/develop bookings & tickets`
  - [x] Bookings end to end: add by type, Tickets list with Next up and Only mine, details, edit, delete (AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-10, AC-12, AC-13, AC-14, AC-15)
  - [x] Bookings in the Plan: read only rows, hotel nights and car rental days (AC-11)
  - [x] Ticket files on R2, after the one time bucket setup: upload, open, delete, trip delete cleanup (AC-7, AC-8, AC-9, AC-10, AC-15)
  - [x] Tests and route checks (AC-1, AC-4, AC-8, AC-10, AC-11, AC-12, AC-13, AC-14)
Spec [0007](../specs/0007-bookings-tickets/index.md) · code in `shared/schema/booking-api.ts`, `server/domain/bookings.ts`, `server/bookings/bookings.ts`, `server/bookings/attachments.ts`, `server/storage/`, `server/routes/bookings.ts`, `src/lib/bookings.ts`, `src/lib/booking-rules.ts`, `src/lib/booking-files.ts`, `src/lib/file-rules.ts`, `src/components/booking-files.tsx`, `src/lib/plan.ts`, `src/components/booking-sheet.tsx`, `src/components/booking-details-sheet.tsx`, `src/components/plan-day.tsx`, `src/routes/_app/trips/-booking-parts.tsx`, `src/routes/_app/trips/$tripId/tickets.tsx`, `src/routes/_app/trips/$tripId/plan.tsx`, `tests/bookings.test.ts`, `scripts/check-bookings.ts`

### 9. Trip contacts · done
Driver, hotel, guide, and emergency numbers for the trip, with one tap call or WhatsApp, optionally linked to a day or booking.
**Done when:** you can add, edit, and delete contacts, tapping one opens a call or WhatsApp, and linked contacts show on their day or booking.
- [x] Design it (spec): `/architect trip contacts`
- [x] Build it: `/develop trip contacts`
  - [x] Contacts API and the Contacts section in Tickets & contacts, grouped by role with Call and WhatsApp (AC-1, AC-2, AC-3, AC-4, AC-14, AC-15)
  - [x] Contact sheet: add, edit, phone entry, phone book picker, edit clash, delete with Undo, the 200 limit (AC-5, AC-6, AC-7, AC-8, AC-11, AC-13)
  - [x] Linked contacts on Plan days and in booking details, and link cleanup when a booking or item is deleted (AC-9, AC-10, AC-12)
  - [x] Route checks and tests (AC-6, AC-12, AC-13, AC-14)
Spec [0009](../specs/0009-trip-contacts.md) · code in `shared/schema/contact-api.ts`, `server/contacts/contacts.ts`, `server/routes/contacts.ts`, `server/bookings/bookings.ts`, `server/items/items.ts`, `src/lib/contacts.ts`, `src/lib/contact-rules.ts`, `src/components/contact-row.tsx`, `src/components/contact-sheet.tsx`, `src/components/contact-editor.tsx`, `src/components/contact-sections.tsx`, `src/components/plan-day.tsx`, `src/components/booking-details-sheet.tsx`, `src/routes/_app/trips/$tripId/tickets.tsx`, `src/routes/_app/trips/$tripId/plan.tsx`, `src/routes/_app/trips/-booking-parts.tsx`, `scripts/check-contacts.ts`, `tests/contacts.test.ts`

### 10. Today view & trip stages · done
The trip moves from planning to live to completed based on its dates (or by hand). While live, a Today screen shows what's next with a countdown, today's timeline, and one tap to the next ticket, contact, and directions.
**Done when:** stage changes on its own with the dates and can be set by hand, Today shows the next item and countdown, finished items show as done, and the next ticket and contact open in one tap.
- [x] Design it (spec): `/architect today view & trip stages`
- [x] Build it: `/develop today view & trip stages`
  - [x] Live Today: Next up with countdown, today's timeline with done and Now, Ticket, Call and Directions, empty day and live early (AC-1, AC-4, AC-5, AC-6, AC-7, AC-8, AC-10, AC-11, AC-12, AC-13, AC-14, AC-20)
  - [x] Tick items done for the group, blocked offline (AC-9, AC-18, AC-19)
  - [x] Start or end a trip by hand with Undo, plus the planning and completed layouts (AC-2, AC-3, AC-15, AC-16)
  - [x] Optional item end time in the item sheet, Plan and Today (AC-17)
  - [x] Tests and route checks (AC-2, AC-3, AC-8, AC-9, AC-17, AC-19)
Spec [0010](../specs/0010-today-view-trip-stages.md) · code in `shared/time.ts`, `shared/schema/item-api.ts`, `shared/schema/trip-api.ts`, `server/domain/items.ts`, `server/items/items.ts`, `server/trips/trips.ts`, `server/routes/plan.ts`, `server/routes/trips.ts`, `src/lib/today.ts`, `src/lib/items.ts`, `src/lib/trips.ts`, `src/lib/plan.ts`, `src/components/today-parts.tsx`, `src/components/timeline-row.tsx`, `src/components/item-sheet.tsx`, `src/components/plan-day.tsx`, `src/routes/_app/trips/$tripId/index.tsx`, `src/routes/_app/trips/$tripId/plan.tsx`, `src/routes/_app/trips/-item-parts.tsx`, `tests/today.test.ts`, `scripts/check-today.ts`

### 21. Trip home redesign · done
One photo led journey: an opening screen with your next trip, trips as sideways photo cards plus a See all grid, real place photos as covers (your own photo kept on your device), and a new trip flow that starts with a wheel of countries and states.
**Done when:** the app opens on the opening screen (signed in and out), trips scroll sideways and open with a grow transition, every trip can have a place photo the group shares, a new trip is made through the wheel, and your own cover and background never leave your device.
- [x] Design it (spec): `/architect trip home redesign`
- [x] Build it: `/develop trip home redesign`
  - [x] Place photos as covers, the trips carousel and the See all grid (AC-6, AC-7, AC-8, AC-9, AC-11, AC-12, AC-13, AC-14, AC-23, AC-24, AC-27)
  - [x] The opening screen, signed in and out, replacing /welcome, with grow transitions (AC-1, AC-2, AC-3, AC-4, AC-10)
  - [x] The destination wheel and the new trip flow (AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22)
  - [x] Your own cover and opening background on the device, and the `design.md` update (AC-5, AC-25, AC-26)
Spec [0008](../specs/0008-trip-home-redesign/index.md) · code in `shared/schema/photo.ts`, `server/photos/`, `server/routes/place-photos.ts`, `src/components/cover.tsx`, `src/components/trip-carousel.tsx`, `src/components/trip-photo-card.tsx`, `src/components/photo-stack.tsx`, `src/components/cover-sheet.tsx`, `src/lib/trip-home.ts`, `src/lib/place-photos.ts`, `src/routes/_app/trips/index.tsx`, `src/routes/_app/trips/all.tsx`, `scripts/check-place-photos.ts`, `scripts/build-places.ts`, `public/places/`, `public/scenery/`, `src/routes/index.tsx`, `src/routes/_app/trips/new.tsx`, `src/components/destination-wheel.tsx`, `src/components/photo-backdrop.tsx`, `src/components/place-search-sheet.tsx`, `src/lib/places.ts`, `src/lib/device-db.ts`, `src/lib/scenery.ts`, `tests/trip-home.test.ts`

### 22. Navigation redesign · done
Five clear trip tabs (Plan, Tickets, Prep, Money, Album; a finished trip shows Summary, Album, Itinerary), trip settings behind a dots menu, one Trips page with a Trips | Albums switch, and on a laptop a left sidebar with a centred page column.
**Done when:** the trip has the five tabs on a phone, Packing and To do sit together under Prep, Settings opens from the dots menu, Trips and Albums switch from the top of the page, a laptop shows a sidebar instead of the pill bar, and every old link still opens the right screen.
- [x] Design it (spec): `/architect navigation redesign`
- [x] Build it: `/develop navigation redesign`
  - [x] Tabs and routes on a phone: one tab list, Money rename, redirects for old paths (AC-1, AC-2, AC-6, AC-7, AC-18)
  - [x] Prep: Packing then To do on one page with anchors (AC-4, AC-5)
  - [x] Settings page and the dots menu (AC-3, AC-8, AC-9)
  - [x] Trips | Albums switch (AC-10, AC-11)
  - [x] Laptop sidebar and centred column, then route checks and tests (AC-12 to AC-17, AC-19 to AC-21). Sidebar, pill bar hiding, column widths and toast offset are in the code and the no sidebar rule has a test; a look on a real laptop is still to do. Spec 0018 carries a note that the trip has five tabs (no Today). Marked done without the real device check.
Spec [0018](../specs/0018-navigation-redesign.md) · code in `src/lib/trip-nav.ts`, `src/components/sidebar.tsx`, `src/components/pill-nav.tsx`, `src/components/app-shell.tsx`, `src/routes/_app.tsx`, `src/routes/_app/trips/$tripId.tsx`, `src/routes/_app/trips/$tripId/prep.tsx`, `src/routes/_app/trips/$tripId/money.tsx`, `src/routes/_app/trips/$tripId/settings.tsx`, `src/routes/_app/trips/index.tsx`, `src/routes/_app/albums.tsx`, `src/index.css`

## Release 2: Works offline, installs like an app

### 11. Install & offline use · done
Install the app on your phone's home screen, and keep the itinerary, tickets, attachments, and contacts usable with no signal. Changes made offline sync when you're back online.
**Done when:** the app installs on Android and iPhone, a saved trip opens fully offline, and an offline edit reaches companions after reconnecting without losing anyone's changes.
- [x] Design it (spec): `/architect install & offline use`
- [x] Build it: `/develop install & offline use`
  - [x] Open offline: saved cache and queue in Dexie, clearing rules (AC-3, AC-4, AC-5, AC-19)
  - [x] Edit offline: mutation defaults, optimistic builders, replay rules, "Didn't sync" list, status bar, online only actions (AC-6 to AC-12)
  - [x] Stay in sync: trip `rev`, `POST /api/sync`, phone sync loop and merge (AC-13 to AC-16)
  - [x] Tickets offline: background downloads, in app viewer, cleanup (AC-17 to AC-20)
  - [x] Install: install card, account menu entry, device test on Android and iPhone (AC-1, AC-2, AC-3)
Spec [0011](../specs/0011-install-offline-use/index.md) · code in `src/lib/device-store.ts`, `src/lib/offline-cache.ts`, `src/lib/session.ts`, `src/main.tsx`, `src/components/account-menu.tsx`, `vite.config.ts`, `src/lib/query.ts`, `src/lib/offline-queue.ts`, `src/lib/replay-rules.ts`, `src/lib/api-error.ts`, `src/lib/optimistic.ts`, `src/lib/items.ts`, `src/lib/bookings.ts`, `src/lib/contacts.ts`, `src/lib/trips.ts`, `src/components/sync-status.tsx`, `src/routes/_app.tsx`, `tests/offline.test.ts`, `server/trips/rev.ts`, `server/sync/`, `server/routes/sync.ts`, `shared/schema/sync-api.ts`, `src/lib/sync.ts`, `src/lib/sync-rules.ts`, `scripts/check-sync.ts`, `scripts/backfill-rev.ts`, `tests/sync.test.ts`, `src/lib/offline-files.ts`, `src/lib/offline-file-rules.ts`, `src/components/file-viewer.tsx`, `src/components/booking-files.tsx`, `tests/offline-files.test.ts`, `src/lib/install.ts`, `src/lib/install-rules.ts`, `src/components/install-card.tsx`, `src/routes/_app/trips/index.tsx`, `tests/install.test.ts`

## Release 3: Reminders & notifications

### 12. Reminders & notifications · done
Reminders inside the app, worked out on your phone from the saved trip so they also work offline: a reminder before items and bookings, leave by alerts (from a travel time typed on the item), and a morning summary on trip days. A bell next to your avatar lists them. Each person controls what they get, and what you have read follows your account. Phone push with the app closed is deferred (spec 0001, spec 0012).
**Done when:** a reminder shows at the set time before an item or booking and a leave by alert shows when a travel time is set, the morning summary shows on trip days, all of it works with no signal, you can turn each type on or off and mute a trip, and reading a reminder on one device clears it on your others.
- [x] Design it (spec): `/architect reminders & notifications`
- [x] Build it: `/develop reminders & notifications`
  - [x] Reminders before items from your saved trip: move the done rule to `shared/`, derive them, the bell, toasts, tap to open (AC-1, AC-2, AC-5, AC-6, AC-7, AC-13)
  - [x] Your reminder settings and muting a trip (AC-10, AC-11)
  - [x] Read state synced to your account, with the offline queue changes and cleanup (AC-8, AC-9, AC-14)
  - [x] Travel time on items and bookings, morning summary and leave by (AC-3, AC-4, AC-12)
  - [x] Route checks and tests (AC-1 to AC-14)
Spec [0012](../specs/0012-reminders-notifications.md) · code in `shared/reminders.ts`, `shared/time.ts`, `shared/schema/reminder-settings.ts`, `shared/schema/travel.ts`, `server/reminders/`, `server/notifications/`, `server/routes/reminder-settings.ts`, `server/routes/notifications.ts`, `server/trips/cascade.ts`, `src/lib/reminders.ts`, `src/lib/reminder-data.ts`, `src/lib/reminder-rules.ts`, `src/lib/offline-queue.ts`, `src/components/reminder-bell.tsx`, `src/components/reminder-settings-sheet.tsx`, `scripts/check-reminders.ts`, `tests/reminders.test.ts`

## Release 4: Checklists & to dos

### 13. Packing checklist · done
A shared trip list plus a personal list for each person, in a new Packing tab. Items can be given to someone ("Ravi brings the speaker"), grouped by section, added fast by typing or pasting a list, and ticked off into a Packed section. Everything works offline. No templates (dropped when this was designed).
**Done when:** you can add and tick items on shared and personal lists, give a shared item to a companion, personal items stay private, and it all works offline.
- [x] Design it (spec): `/architect packing checklist`
- [x] Build it: `/develop packing checklist`
  - [x] Data and server: schema, privacy, limit, routes, idempotent create, tick and assign rules (AC-7, AC-10, AC-13, AC-14, AC-19)
  - [x] Sync, leaver cleanup and trip delete, remove the templates stub (AC-15, AC-16, AC-18)
  - [x] App data and offline queue wiring (AC-17, AC-18)
  - [x] First usable page: Packing tab, Shared and Mine, add box, tick, Packed section (AC-1, AC-2, AC-3, AC-4, AC-6, AC-20)
  - [x] Item sheet, delete with Undo, Assigned to me (AC-5, AC-9, AC-10, AC-11)
  - [x] Paste a list, Untick all, tests and route checks (AC-8, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-19)
Spec [0013](../specs/0013-packing-checklist.md) · code in `shared/schema/packing.ts`, `shared/schema/packing-api.ts`, `shared/packing-rules.ts`, `server/domain/packing.ts`, `server/packing/packing.ts`, `server/routes/packing.ts`, `server/sync/sync.ts`, `server/trips/cascade.ts`, `src/lib/packing.ts`, `src/lib/packing-rules.ts`, `src/lib/optimistic.ts`, `src/components/packing-parts.tsx`, `src/routes/_app/trips/$tripId/packing.tsx`, `scripts/check-packing.ts`, `tests/packing.test.ts`, `tests/packing-offline.test.ts`

### 14. To do list · done
Trip tasks on a shared list and a private list, with who's doing them ("buy travel insurance", "book the cab"). Add fast by typing or pasting, tick into a Done section, give a shared task to a companion. Works offline. No due dates and no reminders (dropped when this was designed).
**Done when:** you can add, assign, and tick tasks on shared and personal lists, personal tasks stay private, and it all works offline.
- [x] Design it (spec): `/architect to do list`
- [x] Build it: `/develop to do list`
  - [x] Data and server: schema, privacy, limit, routes, idempotent create, tick and assign rules (AC-7, AC-10, AC-13, AC-14, AC-19)
  - [x] Sync, leaver cleanup and trip delete (AC-15, AC-16, AC-18)
  - [x] App data and offline queue wiring (AC-17, AC-18)
  - [x] First usable page: To do pill, Shared and Mine, add box, tick, Done section, six item bar at 360px (AC-1, AC-2, AC-3, AC-4, AC-6, AC-20, AC-21)
  - [x] Task sheet, delete with Undo, Assigned to me, paste a list, Reopen all done, tests and route checks (AC-5, AC-8 to AC-13, AC-14 to AC-17, AC-19)
Spec [0014](../specs/0014-todo-list.md) · code in `shared/schema/todos.ts`, `shared/schema/todos-api.ts`, `server/domain/todos.ts`, `server/todos/todos.ts`, `server/routes/todos.ts`, `server/sync/sync.ts`, `server/trips/cascade.ts`, `src/lib/todos.ts`, `src/lib/todo-rules.ts`, `src/lib/optimistic.ts`, `src/components/todo-parts.tsx`, `src/components/pill-nav.tsx`, `src/routes/_app/trips/$tripId/todos.tsx`, `scripts/check-todos.ts`, `tests/todos.test.ts`, `tests/todos-offline.test.ts`

## Release 5: Budget & expenses

### 15. Budget & expenses · done
A planned budget for the trip and by category (stay, travel, food, activities, shopping, other), quick expense entry during the trip with who paid and who it's split between, and a settle up view of the fewest payments that make everyone even. One currency per trip. Lives in a Budget row inside More, with Expenses, Budget and Settle up tabs.
**Done when:** you can set a budget, log a split expense in a few taps, see planned vs spent by category, and see a correct who owes whom list that you can mark as settled.
- [x] Design it (spec): `/architect budget & expenses`
- [x] Build it: `/develop budget & expenses`
  - [x] Shared rules, records, server routes, rights, limits and currency lock (AC-4, AC-5, AC-6, AC-7, AC-10, AC-12 to AC-15, AC-17 to AC-19, AC-21, AC-24)
  - [x] Sync, leaver and trip delete handling, app data and offline queue wiring (AC-20, AC-22, AC-23)
  - [x] First usable page: Budget row in More, Expenses tab, Log expense sheet with the equal split (AC-1, AC-2, AC-3, AC-25)
  - [x] Split controls, edit and delete with Undo (AC-4, AC-7, AC-8)
  - [x] Budget tab, set budget, Settle up tab, tests and route checks (AC-9 to AC-16, AC-5 to AC-8, AC-17 to AC-24)
Spec [0015](../specs/0015-budget-expenses.md) · code in `shared/balances.ts`, `shared/spend.ts`, `shared/schema/expense.ts`, `shared/schema/settlement.ts`, `shared/schema/money-api.ts`, `server/domain/money.ts`, `server/money/money.ts`, `server/routes/money.ts`, `server/sync/sync.ts`, `server/items/items.ts`, `src/lib/money.ts`, `src/lib/optimistic.ts`, `src/components/money-parts.tsx`, `src/components/budget-parts.tsx`, `src/routes/_app/trips/$tripId/budget.tsx`, `src/routes/_app/trips/$tripId/more.tsx`, `scripts/check-money.ts`, `tests/money.test.ts`, `tests/money-offline.test.ts`

## Release 6: The album

### 16. Trip album on your device · done
Add photos from your gallery to an Album tab on each trip. They're shrunk and saved on your device first (and backed up to your account, spec 0022), grouped by trip day (read from the date inside each photo), and can be linked to an itinerary item or booking, with captions, favorites, hand ordering, a cover photo that is also your own trip cover, and a storage line that says whether the browser will keep them. Each person's album is their own. Albums of trips you left stay on the device until you delete them.
**Done when:** photos you add stay on your device after closing the app, show grouped by day and place, companions never see them, the album works with no signal, and the app asks the browser to keep the storage permanently and shows whether it is protected.
- [x] Design it (spec): `/architect trip album on your device`
- [x] Build it: `/develop trip album on your device`
  - [x] Device store and pure rules: Dexie version 3 tables, day, order and duplicate rules, tests (AC-9, AC-12, AC-17, AC-22, AC-23)
  - [x] Add pipeline: exifr date, shrink and thumbnail, batch limits, interrupted and storage full handling, persist request (AC-8, AC-10 to AC-14)
  - [x] First usable page: Album pill (360px check), day sections, grid, add flow, storage line (AC-1 to AC-5, AC-7, AC-28, AC-29)
  - [x] Viewer, organising, cover and share: swipe viewer, caption, favorite, move, attach, select, reorder, cover, share (AC-6, AC-15 to AC-21)
  - [x] Entry points, `/albums` and trip gone: Today and item and booking buttons, past trip albums, remove all, accounts and offline (AC-7, AC-21, AC-23 to AC-27)
Spec [0016](../specs/0016-trip-album-on-device.md) · code in `src/lib/device-store.ts`, `src/lib/device-db.ts`, `src/lib/album-rules.ts`, `src/lib/album.ts`, `src/components/album-parts.tsx`, `src/components/photo-viewer.tsx`, `src/routes/_app/trips/$tripId/album.tsx`, `src/routes/_app/albums.tsx`, `src/routes/_app/trips/$tripId/more.tsx`, `src/routes/_app/trips/$tripId/index.tsx`, `src/routes/_app/trips/-item-parts.tsx`, `src/routes/_app/trips/-booking-parts.tsx`, `src/components/account-menu.tsx`, `tests/album-rules.test.ts`

### 17. Album backup export · done
Download a trip's album as a ZIP (photos plus captions), so a trip is never lost if the browser clears storage.
**Done when:** you can export an album to a ZIP that opens on a computer with photos organized by day.
- [x] Design it (spec): `/architect album backup export`
- [x] Build it: `/develop album backup export`
  - [x] Pure rules and tests: safe names, day folders, part plan, index page, captions and manifest text (AC-4 to AC-9, AC-12)
  - [x] First usable page: Export button and sheet, one ZIP built in the browser and saved (AC-1 to AC-3, AC-13, AC-20)
  - [x] Parts for big albums: part planner, parts list, Saved and Save again (AC-10, AC-11, AC-14)
  - [x] Failures and limits: unreadable photo, out of room, no changes while building (AC-17 to AC-19)
  - [x] Last exported line, accessibility, real phone test with a large album, tests (AC-15, AC-16, AC-21). Line and sheet are built; a check in a real browser and the large album phone test are still to do Marked done without the real device check.
Spec [0017](../specs/0017-album-backup-export.md) · code in `src/lib/export-rules.ts`, `src/lib/export-build.ts`, `src/lib/album-export.ts`, `src/lib/album.ts`, `src/lib/device-store.ts`, `src/components/export-parts.tsx`, `src/components/album-parts.tsx`, `src/routes/_app/trips/$tripId/album.tsx`, `tests/export-rules.test.ts`, `tests/album-export.test.ts`

### 23. Album photo sync · in-progress
Your album photos back up to your account and show on every device you sign in on. The phone copy stays first, so adding works offline. Each account gets 3 GB, a warning at 80%, and adding is blocked at the limit.
**Done when:** a photo added on one phone appears on a second phone, delete and edits follow, and adding is blocked once the space is full.
- [x] Design it (spec): `/architect album photo sync`
- [ ] Build it: `/develop album photo sync`
  - [x] Limit constants, collections, indexes and the upload, confirm and link routes with the atomic space check (AC-1, AC-9, AC-11, AC-13, AC-14, AC-16, AC-17)
  - [x] List by cursor, edit and delete routes, stale upload clean up (AC-5, AC-6, AC-8)
  - [x] Phone database upgrade, upload worker and first usable album sync (AC-2, AC-3, AC-7, AC-15, AC-18, AC-19)
  - [x] Edits and deletes sync, usage footer, warning and blocked Add (AC-5, AC-6, AC-12, AC-13). Covers have their own milestone below
  - [ ] Existing photos upload on their own, export fetches missing images, update spec 0016 (AC-4, AC-20). Upload and export are built; spec 0016 gets its wording updated in the same build (spec 0022 task 11)
  - [x] Cover sync: the cover flag on the server, phones apply it, send it and send existing covers once (AC-21 to AC-27)
Spec [0022](../specs/0022-album-photo-sync/index.md) · code in `server/album/photos.ts`, `server/routes/photos.ts`, `shared/schema/album-photo.ts`, `src/lib/photo-sync.ts`, `src/lib/photo-sync-rules.ts`, `src/lib/photo-outbox.ts`, `src/lib/photo-space.ts`, `src/lib/album.ts`, `src/lib/device-store.ts`, `server/indexes.ts`, `scripts/check-photos.ts`, `tests/photo-sync-rules.test.ts`

### 18. Completed trip summary · done
When a trip ends, a summary page shows the album cover, trip highlights, total spent by category, and the final settle up.
**Done when:** a completed trip opens to its summary with correct totals and links to the album and itinerary.
- [x] Design it (spec): `/architect completed trip summary`
- [x] Build it: `/develop completed trip summary`
  - [x] Pure rules and tests, then the Summary route, tab and redirect for a completed trip (AC-1 to AC-3, AC-6, AC-7)
  - [x] Header, trip in numbers, who's going, links and the early end line (AC-4, AC-5, AC-8, AC-12)
  - [x] Money part: total, categories, who owes whom (AC-10, AC-11, AC-16)
  - [x] Your photos, offline and loading behaviour, 360px and accessibility (AC-9, AC-13 to AC-15, AC-17). Built; a look on a real phone is still to do
  - [x] Tidy the old wording in specs 0010 ("Trip finished" card) and 0018 (finished trip tabs)
Spec [0023](../specs/0023-completed-trip-summary.md) · code in `src/lib/summary-rules.ts`, `src/routes/_app/trips/$tripId/summary.tsx`

## Release 7: Share your itinerary

### 19. Shareable itinerary link · done
Make a cleaned up, read only copy of the itinerary (days, places, timings, how you got around, tips, optionally rough costs and a few photos) that anyone can open by link without an account. You preview it and hide items before sharing.
**Done when:** the shared page opens without signing in, shows only public fields, never shows tickets, booking references, numbers, contacts, attachments, or expenses, and reflects what you hid in the preview.
- [x] Design it (spec): `/architect shareable itinerary link`
- [x] Build it: `/develop shareable itinerary link`
  - [x] Server: schema field and indexes, owner publish, update and turn off routes, the public data route (AC-3 to AC-7, AC-15 to AC-17, AC-19)
  - [x] The public page and a first usable Share page: publish, copy link, turn off (AC-1, AC-3, AC-5, AC-7 to AC-10, AC-13)
  - [x] Hide switches, costs switch, live preview, and Changed since you published with Update (AC-2, AC-4, AC-6, AC-11, AC-12)
  - [x] Link preview in chat apps (AC-14)
  - [x] Trip delete and ownership handover, route checks and tests (AC-18, AC-19)
Spec [0024](../specs/0024-shareable-itinerary-link.md) · code in `shared/schema/shared-itinerary.ts`, `server/share/share.ts`, `server/routes/share.ts`, `server/routes/public.ts`, `server/public/itinerary.ts`, `server/indexes.ts`, `scripts/check-share.ts`, `tests/public-itinerary.test.ts`, `src/routes/s.$slug.tsx`, `src/routes/_app/trips/$tripId/share.tsx`, `src/lib/share.ts`, `src/lib/share-rules.ts`, `src/components/account-menu.tsx`, `tests/share-rules.test.ts`, `src/components/shared-itinerary.tsx`, `server/share/page-head.ts`, `server/routes/share-page.ts`, `api/index.ts`, `vercel.json`, `tests/share-page.test.ts`

### 20. Itinerary PDF · done
Download the same cleaned up itinerary as a PDF to send to people.
**Done when:** the PDF matches the shared page's content, reads well on a phone and printed, and contains no private data.
- [x] Design it (spec): `/architect itinerary PDF`
- [x] Build it: `/develop itinerary pdf`
  - [x] Add pdfmake and the two fonts, prove Hindi shaping, then a plain PDF from a Download PDF button on the Share page (AC-1 to AC-8, AC-10, AC-14, AC-15)
  - [x] Cover photo with credit, and the footer with the date made and page numbers (AC-5, AC-9, AC-13)
  - [x] Share sheet with the file, falling back to download (AC-12)
  - [x] Note on the Share page for text the fonts cannot draw (AC-11)
  - [x] Real phone check and tidy (AC-10, AC-12) Marked done without the real device check.
Spec [0025](../specs/0025-itinerary-pdf.md) · code in `src/lib/pdf-rules.ts`, `src/lib/pdf.ts`, `src/lib/pdf-delivery.ts`, `src/routes/_app/trips/$tripId/share.tsx`, `vite.config.ts`, `tests/pdf-rules.test.ts`, `tests/pdf-delivery.test.ts`

## Deferred
Out of scope for now, kept here so the plan stays honest.
- **Live flight and train status**: delays and gate changes · needs a decision
- **Ticket parsing**: fill in a booking from an email or PDF · needs a decision
- **Map view**: all trip places on a map · needs a decision
- **Weather alerts**: forecast for the day's places · needs a decision
- **Auto photo import**: suggest photos by trip date and location · needs a decision
- **Restore album from ZIP**: read an exported ZIP (its `manifest.json`) back into the app · needs a decision · from spec 0017
- **Password reset email**: needs an email service · from spec 0004 · needs a decision
- **Sign in audit log**: a record of sign ins, if the group grows · from spec 0004 · needs a decision
- **Activity feed**: who changed what in the trip
- **Multiple currencies**: log in local currency, convert to home currency · needs a decision
- **Error monitoring**: see crashes from your phone · needs a decision
- **Share link controls**: hide shared links from search engines and turn them off
- **Photo trip covers**: swap the gradient covers for bundled landscape photos under the same keys · from spec 0003
- **Item end time**: "10:00 to 12:30" on itinerary items, once Today view needs real durations · from spec 0006
- **Rename and delete categories**: manage a trip's item categories · from spec 0006
- **Drag items across days**: move an item to another day by dragging · from spec 0006
- **Local time zones for bookings**: show flight and hotel times in local time abroad · from spec 0007 · needs a decision
- **Trip documents**: visa, insurance and other files not tied to a booking · from spec 0007
- **HEIC to JPEG on upload**: so iPhone photos open on Android · from spec 0007
- **Cities in the destination wheel**: a third level below states · from spec 0008 · needs a decision
- **"Surprise me" wheel spin**: a random spin to a place · from spec 0008
- **Offline file uploads**: attach a ticket with no signal, upload later · from spec 0011
- **Offline storage screen**: list saved files per trip with sizes and a remove button · from spec 0011
- **Same field conflict screen**: show both versions when two people change the same field · from spec 0011 · needs a decision
- **Live updates**: push or a socket instead of the 2 minute sync · from spec 0011 · needs a decision
- **Phone push reminders**: reminders with the app closed, including iPhone after install; needs an exact minute timer outside Vercel's daily job, push keys and a custom service worker · from spec 0012 · needs a decision
- **Companion changed the plan alerts**: tell the group when someone edits the plan or tickets · from spec 0012 · needs a decision
- **Live travel time for leave by**: a routing service from your location instead of a typed travel time · from spec 0012 · needs a decision

## Legend

**The decision box.** Every feature that needs a decision carries one sub task whose label ends with `(spec)`. Its wording varies (`Design it (spec)` normally, `Decide the stack (spec)` on Stack & architecture), so skills find it by that `(spec)` ending, never by an exact label. Every other box is an execution box, and `/architect` never ticks one.

**Feature lifecycle**: how a feature changes over time, and who updates it:

| State | Set by | The feature shows |
|---|---|---|
| `planned` · needs a decision | `/scope` | one box: `Design it (spec): /architect <feature>` |
| `in-progress` (designed) | **`/architect` when the spec is saved** | `Design it` ticked, spec linked, `Build it: /develop <feature>` with **2 to 5 milestones**, plus the tier's closing boxes (none at Prototype) |
| `in-progress` (building) | `/develop` | milestone boxes tick one by one, code pointer filled in |
| `done` | **you, when you decide**; `/sync` reconciles | at Prototype, `/develop` is the last stage, so the feature can be called done right after it |

- **Next step** = the first unticked box (always a command or a tracked milestone).
- **needs a decision** = run `/architect` first, otherwise go straight to `/develop` (or `/audit` for standards and tooling). The tag drops once the spec is saved.
- **Atomic build tasks live in the spec's `## Build plan`, not here**. The scope only shows the milestone summary.
- **Status** `planned` → `in-progress` → `done`, plus `existing` (built before this workflow) and `dropped` (removed from scope, kept for history).
- **Approach tag** beside a heading (e.g. `· Journey`) overrides the project default for that feature. No tag means it uses the default.
- **Workflow tier tag** beside a heading (e.g. `· Alpha`) gives that one feature more or less checking than the default. No tag means it uses the default.
- **Workflow** (header line) is the project default for what runs after `/develop`: **Prototype** = nothing (trust develop's own build check); **Alpha** = `/check verify`; **Beta** = `/check verify` then `/test`; **GA** = adds a fresh model `/check review` then `/document`. A feature built on a decision nobody has confirmed yet (an `Assumed` spec) stays flagged, but that never blocks `done`.
- **Pointer line** (`spec <n> · code in <path>`): the spec link is added by `/architect`, the code path by `/develop`.
