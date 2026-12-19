# 0018. Navigation redesign

**Date**: 2026-12-02
**Status**: Accepted

## Summary

> Update 2026-12-20: the live trip now has five tabs (Plan, Tickets, Prep, Money, Album); there is no separate Today because Plan opens on the day that matters, and a finished trip shows Summary, Album and Itinerary. Read "six tabs" below as these.

The trip gets six tabs with clear names: Today, Plan, Tickets, Prep (Packing then To do on one page), Money and Album. Everything about the trip itself (details, cover, invite, members, leave or delete) moves behind a dots menu in the trip header, which opens a Settings page. Trips and Albums become two sides of one switch at the top of the page. On a laptop (1024px and wider) a left sidebar replaces the floating phone bar, and pages sit in a centred column. Nothing in the data or the server changes; this is all screens, routes and layout.

## Context

The trip bar grew one feature at a time. Today it holds Today, Plan, Tickets, Packing, To do and More. Money (Budget) and Album are buried inside More, so two of your biggest features take two taps to reach, and Packing and To do each spend a whole slot on a small list. The labels also do not say what a screen is for ("More", "Budget" for something that also holds settling up).

Trips and your photo albums live on two unrelated screens. Albums is reached from the account menu ("Photos on this device"), which most people will never open. The trip's own settings sit in a tab that looks like any other part of the plan.

The app is a mobile first PWA (a web app you install on your phone), but you also use it on a laptop. There the floating pill bar sits in the middle of a wide empty screen. A centred column (`--page-max: 46rem`) already exists from spec 0003, so wide screens do not stretch, but there is no persistent way to move around. One person builds this, the workflow level is Prototype, and the data model is untouched, so the work is routing, layout and moving existing screens, not new behaviour.

## Requirements

**User stories**:
- As a traveller on my phone, I want Money and Album one tap away, so I do not hunt through More.
- As a traveller, I want packing and to do jobs together under Prep, so "getting ready" is one place.
- As a trip owner, I want details, cover, invite, members and leave or delete in one Settings page that does not look like a plan tab.
- As a traveller, I want to flip between my trips and my photo albums from the top of one screen.
- As a laptop user, I want a left sidebar and a centred page, so the app stops looking like a stretched phone.
- As someone with old links (reminders, bookmarks), I want them to still open the right screen.

**Acceptance criteria**:

*Trip tabs*
- **AC-1**: A trip has six tabs, in this order: Today, Plan, Tickets, Prep, Money, Album. They open `/trips/$tripId`, `/plan`, `/tickets`, `/prep`, `/money`, `/album`. There is no Packing, To do or More tab. The same list feeds the phone bar (AC-2) and the sidebar (AC-12), so they can never disagree.
- **AC-2**: On a phone the six tabs show in the floating pill bar, as today: only the active tab shows its label, the others show an icon with a tooltip and a screen reader label. It fits a 360px wide phone with no clipped or overlapping items. Icons: Today (Sun), Plan (CalendarDays), Tickets (Ticket), Prep (Backpack), Money (Wallet), Album (Images).
- **Later changes**: the trip now has five tabs (Plan, Tickets, Prep, Money, Album), with no separate Today. A finished trip shows Summary, Album, Itinerary instead (spec 0023, AC-2). Read AC-1 and AC-2 with this in mind.
- **AC-3**: The Settings page (AC-9) is not a tab. On it no tab is highlighted and the pill highlight is hidden, not stuck on the last tab.

*Prep*
- **AC-4**: Prep is one page with two sections stacked in this order: Packing, then To do. Each section has a heading ("Packing", "To do") with its done count, and keeps everything it has today: its own Shared and Mine tabs, add box, Done section, menu, sheets, Undo, offline behaviour. The two sections keep separate state (picking Mine in Packing does not change To do).
- **AC-5**: Each section has an element id (`packing`, `todos`). Opening `/trips/$tripId/prep#todos` scrolls the To do heading into view below any sticky header; with no hash the page opens at the top.

*Money and Album*
- **AC-6**: Money is the current Budget page, renamed. Its tabs (Expenses, Budget, Settle up) are unchanged. The "More" back link on it is removed, because Money is now a tab. Its heading reads "Money".
- **AC-7**: Album is the current album page with no behaviour change. It shows as a tab, the trip's own `Album` and `Money` rows leave the Settings page, and links that already point at `/trips/$tripId/album` keep working.

*Trip menu and Settings*
- **AC-8**: The trip header has a dots button (label "Trip menu") in its top bar, beside the reminder bell and theme toggle. It opens a menu with exactly three items: **Trip settings** (goes to Settings), **Invite people** (opens the invite sheet, as today), and **Mute reminders** or **Unmute reminders** (for this trip, for you only, as today). Muting needs a connection and shows the existing offline message when there is none (spec 0012, AC-11). Everyone in the trip sees the menu; Invite people follows the same rules as today.
- **AC-9**: Settings is `/trips/$tripId/settings`, the old More page without the Album, Budget and Mute rows. It keeps: Trip details, Cover, Invite people, the Members list with its Make owner and Remove actions, Leave trip, Hand over, Delete trip, and the offline note. All permissions and confirm dialogs are unchanged; the server still checks every action (spec 0005, AC-15). It has a back link "Back to the trip" and its own heading "Trip settings".

*Trips | Albums*
- **AC-10**: The Trips page and the Albums page both show one switch near the top with two parts, "Trips" and "Albums". The current one is marked with `aria-current="page"` and filled. Tapping the other goes to `/trips` or `/albums`. The switch also shows on `/trips/all` (as "Trips"). It is two links, not a stored setting, so Back, refresh and bookmarks all work.
- **AC-11**: Each side keeps its existing extras: Trips has New trip, See all and the install card; Albums has the wheel button (`?view=wheel`), the Photo actions menu, per album delete and the gone trip albums (spec 0016, AC-23 to AC-25). The Albums page heading reads "Albums" (was "Photos"). "Photos on this device" stays in the account menu and goes to `/albums`.

*Laptop sidebar and column*
- **AC-12**: From 1024px wide, a fixed left sidebar (16rem) shows on every signed in page except the full screen ones (AC-16). It has, top to bottom: the app name, links **Trips** and **Albums** (current one marked), a **New trip** button, and at the bottom the account menu. Inside a trip it also shows a section headed with the trip name and its dates, listing the six tabs (current one marked), above the bottom account menu. On the Settings page the trip section shows and no tab is marked.
- **AC-13**: Below 1024px there is no sidebar and the pill bar shows. From 1024px the pill bar is gone (not just hidden from sight; it is not focusable and not announced). The two navs are never both on screen.
- **AC-14**: The page column stays centred. Inside a trip, and on Settings, it is 46rem wide. On Trips, All trips and Albums it is up to 72rem wide. The column is centred in the space right of the sidebar, not in the whole window. Backgrounds, the trip cover and the sticky day bars still run to the edges of that space.
- **AC-15**: On a laptop the account menu is in the sidebar only (the copy in the page header is hidden), so it is not shown twice. The reminder bell and theme toggle stay in the page header.
- **AC-16**: There is no sidebar on the new trip flow (`/trips/new`), the Albums wheel view (`?view=wheel`), the opening screen, sign in, sign up and the invite join page. Those are full screen or signed out.
- **AC-17**: Toasts sit above the pill bar on a phone and at the normal bottom offset on a laptop (no bar to clear). Phone bottom clearance for the pill bar (`pb-pill-nav`) does not apply on a laptop.

*Old links*
- **AC-18**: Old paths redirect (replacing history, no flash of the old page): `/trips/$tripId/more` to `/settings`; `/budget` to `/money`; `/packing` to `/prep#packing`; `/todos` to `/prep#todos`. Search strings that still apply are kept. `/tickets?booking=` (reminders, spec 0012, AC-6) and `/album?photo=` (spec 0016) are unchanged and keep working.

*Offline and access*
- **AC-19**: Navigation works with no signal. The sidebar's trip name and dates come from the trip already saved on the phone (spec 0011), the same source the trip header uses. Nothing in this spec adds a server call, a table or a field.
- **AC-20**: Every nav target (tabs, switch, sidebar links, dots menu) is at least 44px high, works by keyboard, and has a visible focus ring. The current item is shown by `aria-current="page"` and a filled style, never by colour alone. The sidebar is a `nav` with a name ("App"); the trip tabs are a `nav` named "<trip name> sections". The dots menu is a real menu (arrow keys, Escape, focus returns to the button).
- **AC-21**: Keyboard open on a phone still hides the pill bar so it never covers an input (existing behaviour, kept).

## Options considered

### Option 1: One shared tab list, sidebar in the app layout, small route moves (chosen)

Define the six tabs once. The phone pill bar and a new sidebar both read that list. The sidebar lives in the signed in layout (`_app.tsx`) so it is the same on every page. Prep, Money and Settings are real routes, with old paths as thin redirects. Packing and To do pages become two sections of Prep.

**Pros**:
- Phone bar and sidebar cannot drift apart.
- Real routes keep Back, refresh, deep links and per tab loaders working.
- No server or data change, so offline and sync are untouched.

**Cons**:
- Touches many files (routes, shell, header, icons, CSS), though each change is small.
- Packing and To do must be pulled out of their page files into reusable sections.

### Option 2: Keep six routes, rename only

Relabel the tabs and move rows around, no sidebar component, no Prep merge. Laptop keeps the floating bar.

**Pros**:
- Smallest change.

**Cons**:
- Does not deliver the sidebar, the Trips and Albums switch, or Prep. The laptop stays a stretched phone.

### Option 3: Tabs as one route with a search param (`?tab=`)

One `/trips/$tripId` route that swaps its body by `?tab=`.

**Pros**:
- One route file for the whole trip.

**Cons**:
- Throws away per tab loaders, route level code splitting and every existing deep link. The reminder link and album photo link would need rewriting. A big rewrite for no gain.

## Decision

**Chosen option**: Option 1: One shared tab list, sidebar in the app layout, small route moves.

Six tabs defined once in `src/lib/trip-nav.ts`, a `Sidebar` component mounted by `_app.tsx` from 1024px, a `TripMenu` (dots) in the trip header, Prep, Money and Settings as routes, and a shared `TripsAlbumsSwitch` on the Trips and Albums pages.

## Rationale

The app already has route per tab and per tab data loaders that give instant, offline ready screens (spec 0011). Keeping that and changing only which routes exist, and how they are reached, is the lowest risk way to get the new shape. A shared tab list is the one real design choice: the phone bar and the sidebar are two views of the same six links, so one list means one place to change when a tab is added.

The sidebar is mounted once in the signed in layout, not in each page, because you asked for the same sidebar everywhere and because pages under `_app` already share that layout. The trip tabs section reads the trip from the query cache the trip route already prefetches, so the sidebar adds no request.

Two routes behind one switch (not one route with state) keeps `/albums` as it is (the account menu, the wheel and gone trip albums already link to it) and keeps each side's loader and offline behaviour separate. Settings as a page (not a menu or sheets) fits the members list, which needs a real list with per person actions. Prep stacks sections instead of a segmented switch, as you chose, so nothing in Packing or To do hides behind a tap.

## Feature design

There is no data model, API or security change. Every action here is a link, a redirect or a layout change. The server's checks on members, owner actions and personal lists stay as they are.

**Route map** (after this spec):

| Path | Screen | Notes |
|---|---|---|
| `/trips` | Trips carousel | Switch: Trips marked |
| `/trips/all` | All trips grid | Switch: Trips marked |
| `/albums` | Albums list, wheel via `?view=wheel` | Switch: Albums marked |
| `/trips/$tripId` | Today | Tab 1, exact match |
| `/trips/$tripId/plan` | Plan | Tab 2 |
| `/trips/$tripId/tickets` | Tickets | Tab 3, `?booking=` kept |
| `/trips/$tripId/prep` | Packing then To do | Tab 4, `#packing` and `#todos` anchors |
| `/trips/$tripId/money` | Money (was Budget) | Tab 5 |
| `/trips/$tripId/album` | Album | Tab 6, `?photo=` kept |
| `/trips/$tripId/settings` | Trip settings (was More) | Not a tab |
| `/trips/$tripId/more`, `/budget`, `/packing`, `/todos` | Redirects (AC-18) | Thin files, `beforeLoad` redirect |

**Layout rules**:
- `--sidebar-w` is `0px` below 1024px and `16rem` from 1024px. `--page-pad` becomes `max(var(--gutter), calc((100vw - var(--sidebar-w) - var(--page-max)) / 2))`. A custom property is worked out where it is declared, so a page that wants 72rem must redeclare both `--page-max` and `--page-pad` on its own wrapper (a `page-wide` utility does this); changing only `--page-max` below would change nothing.
- The signed in layout pads its content left by `--sidebar-w` and draws the sidebar `fixed` inside that gap. `AppShell`'s light theme status strip (iPhone only) and its pill bar clearance are phone only.
- Breakpoint 1024px matches Tailwind `lg`. Use the existing `useMediaQuery('(min-width: 1024px)')` only where JS needs it (the toast offset); everything else is CSS.

**Value sourcing** (where every shown value comes from):

| Action | Value produced / displayed | Source |
|---|---|---|
| Tab links | Six labels, icons, paths | `src/lib/trip-nav.ts` `tripTabs(tripId)`, the one list for pill bar and sidebar |
| Which tab is current | Active tab | The router location (`aria-current` from the router's own match, with `exact` on Today) |
| Sidebar trip section | Trip name and dates | `tripQuery(tripId)` from the query cache, saved on the phone (spec 0011); shows nothing until it loads, never blocks |
| Which trip the sidebar is in | `tripId` | Route params, via `useParams({ strict: false })` |
| Sidebar trip section on Settings | No marked tab | Settings is not in `tripTabs`, so nothing matches |
| Switch current side | Trips or Albums | The router location (`/trips`, `/trips/all` are Trips; `/albums` is Albums) |
| Mute or Unmute label | Whether this trip is muted | `reminderSettingsQuery`, `mutedTripIds` (spec 0012), same as the old More page |
| Invite sheet | Link and member count | `TripInviteSheet` with the trip view (unchanged) |
| Dots menu on Settings | Same menu | The trip header (hero) shows on every trip screen, so the menu is there too |
| Prep scroll target | Which section | The URL hash, handled by the router's hash scroll with `scroll-margin-top` on each section heading |
| Toast offset | Above the bar or normal | `useMediaQuery('(min-width: 1024px)')` plus whether the screen has a pill bar |
| Account menu in sidebar | Same menu | Existing `AccountMenu`, shown in the sidebar from 1024px and in the header below it |

**Key invariants**:
- Exactly one of the pill bar and the sidebar trip tabs is visible at any width.
- The six trip tabs exist in one list only.
- An old URL never shows a 404 for a feature that still exists.
- No screen reads or writes anything new; all offline behaviour (spec 0011) is untouched.

**Security model**: Unchanged. Settings actions (make owner, remove, leave, delete, invite, cover, rename) are still allowed or refused by the server (spec 0005, AC-15). The menu and Settings page hide what you cannot do, only for clarity.

**Configuration required**: None.

**Critical test scenarios**:
- Phone, 360px: the six tab bar shows no clipped or overlapping item, active tab shows its label, verifies **AC-1**, **AC-2**.
- Open Settings: no tab is highlighted, verifies **AC-3**.
- Open `/prep#todos`: the To do heading is in view, Packing's Shared and Mine choice does not change To do's, verifies **AC-4**, **AC-5**.
- Open `/trips/$id/more`, `/budget`, `/packing`, `/todos`: each lands on the new screen, history has no entry for the old path, verifies **AC-18**.
- Tap a booking reminder: still opens Tickets with the sheet, verifies **AC-18**.
- Dots menu: three items only; Mute offline shows the offline message; Trip settings opens Settings, verifies **AC-8**.
- Trips page, tap Albums: lands on `/albums` with Albums marked, Back returns to Trips, verifies **AC-10**.
- Laptop 1280px: sidebar shows, pill bar absent from the tab order, one account menu, column centred right of the sidebar, verifies **AC-12** to **AC-15**.
- Laptop 1023px: pill bar, no sidebar, verifies **AC-13**.
- `/trips/new` and the album wheel on a laptop: no sidebar, verifies **AC-16**.
- Airplane mode: switch, tabs and sidebar trip name all work from saved data, verifies **AC-19**.
- Keyboard only: every nav item reachable, menu closes with Escape and returns focus, verifies **AC-20**.
- Pure rule test for `tripTabs` (six items, order, paths, exact on Today) and for the redirect mapping table, verifies **AC-1**, **AC-18**.

## Build plan

Approach: Skateboard (from the scope header). First a thin version a person could already use, then the laptop and the polish. Each step leaves the app working.

1. **Tabs and routes on a phone.** Add `src/lib/trip-nav.ts` with `tripTabs(tripId)` and the redirect map. Change `NAV_ICONS` to `today`, `plan`, `tickets`, `prep` (Backpack), `money` (Wallet), `album` (Images); update `src/routes/dev.ui.tsx`. Use `tripTabs` in `src/routes/_app/trips/$tripId.tsx`. Rename `budget.tsx` to `money.tsx` (drop the "More" back link, heading "Money"). Add redirect routes for `/more`, `/budget`, `/packing`, `/todos` (AC-18). Regenerate `src/routeTree.gen.ts`. Satisfies **AC-1**, **AC-2**, **AC-6**, **AC-7**, **AC-18**.
2. **Prep.** Move the Packing and To do page bodies out of `packing.tsx` and `todos.tsx` into `PackingSection` and `TodoSection` in `src/components/packing-parts.tsx` and `src/components/todo-parts.tsx`. Add `src/routes/_app/trips/$tripId/prep.tsx` stacking them with ids and `scroll-margin-top`. Delete the old page bodies (the files from step 1 become only redirects). Satisfies **AC-4**, **AC-5**.
3. **Settings and the dots menu.** Rename `more.tsx` to `settings.tsx`; remove its Album, Budget and Mute rows; add the "Back to the trip" link and heading. Pull the mute logic into a shared hook (`useTripMute(tripId)`) in `src/lib/reminders.ts` or beside it. Add `TripMenu` (Trip settings, Invite people, Mute or Unmute) to the hero `topBar` in `$tripId.tsx`, mounting `TripInviteSheet` there. Hide the pill highlight when no tab matches. Satisfies **AC-3**, **AC-8**, **AC-9**.
4. **Trips | Albums switch.** Add `TripsAlbumsSwitch` (two links, `aria-current`) and place it in the `PageHeader` of `trips/index.tsx`, `trips/all.tsx` and `albums.tsx`; rename Albums heading to "Albums". Satisfies **AC-10**, **AC-11**.
5. **Laptop layout.** In `src/index.css` add `--sidebar-w`, update `--page-pad`, add the `page-wide` utility. Build `src/components/sidebar.tsx` (links, trip section from `tripTabs` and `tripQuery`, New trip, account menu) and mount it in `src/routes/_app.tsx` with the content padding and the `hideSidebar` rule for `/trips/new` and `?view=wheel`. Make `PillNav` and the status strip phone only, hide the header `AccountMenu` from 1024px, apply `page-wide` on Trips, All trips and Albums, and update `AppShell`'s toast offset and bottom clearance. Satisfies **AC-12**, **AC-13**, **AC-14**, **AC-15**, **AC-16**, **AC-17**, **AC-21**.
6. **Checks and tests.** Add `tests/trip-nav.test.ts` (tab list and redirect map as pure rules) and a route check script in the style of `scripts/check-todos.ts` that opens each new and old path at 360px and 1280px. Update specs 0010, 0013, 0014 and 0015 text that names the old tabs (see Follow-up). Satisfies **AC-18**, **AC-19**, **AC-20**.

## Consequences

**Positive**:
- Money and Album are one tap from anywhere in a trip; the trip's own settings no longer look like a plan tab.
- Albums finally sit beside Trips instead of in a menu.
- A laptop gets a proper layout without a second app.
- One tab list means adding a seventh area later is a one line change in one place.

**Negative / tradeoffs**:
- Muting reminders is one menu tap deeper than it used to be (it lived on the More page, which was a tab).
- Prep is a long page: Packing and To do lists stacked can get tall, and each section has its own add box. If it gets heavy, a later change can fold finished sections.
- Six tabs is still near the limit for a 360px phone (the pill bar is as full as it was before).
- Redirect files stay in the repo as small stubs.

**Neutral**:
- The reminder deep link (`/tickets?booking=`) and album photo link (`/album?photo=`) do not change.
- Specs 0010, 0013, 0014, 0015 and 0016 name tabs that are now renamed or merged; the text there is updated, but their behaviour rules stand.
- `--page-pad` now depends on `--sidebar-w`; anything that uses `100vw` directly for layout needs the same care.

## Follow-up

- [ ] Add a scope row for this feature (no row matches yet) so `/develop navigation redesign` can tick its tasks.
- [ ] Update the tab names in specs 0010, 0013, 0014, 0015 and `docs/scope/scope.md` after the build.
- [ ] Decide whether to remove "Photos on this device" from the account menu now that Albums is on the Trips switch (kept here to avoid churn).
- [ ] Optional later: remember the last Trips or Albums side; fold Done sections on Prep if the page gets long.
