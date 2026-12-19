# 0010. Today view and trip stages

**Date**: 2026-12-01
**Status**: Accepted

## Summary

While a trip is live, the Today tab becomes a road helper: a big "Next up" card with a countdown and one tap buttons for the ticket, a call, and directions, then today's timeline with done marks anyone can tick. Trips move from planning to live to completed by their dates, and any member can start or end one early (or undo that) from the Today card. Everything is worked out on the phone from data the app already loads, so the only server changes are two small "set this value" endpoints and an optional end time on itinerary items.

## Context

Release 1 promises "see what's next while travelling". The Today tab exists, but it only shows a status card and the member list. On the road, people need three things fast and one handed: what happens next and how long until it starts, the ticket for it, and the number or the map for it.

Most of the rules are already settled. Spec 0002 fixed the stage rule (the later of the hand set stage and the date based stage), the item done rule, and "next ticket". Spec 0001 fixed India time only. `shared/time.ts` already has `tripStage`, `isItemDone`, `isBookingPast`, `compareTimeline` and the `formatRelative` countdown text, and `src/lib/plan.ts` already lays out each day's items and booking rows. What's missing is the screen itself, a way to set `stageOverride` and `doneOverride` (neither is in any API input), and item end times. Items always save `endAt` as null, so under the 0002 rule a 10:00 museum visit counts as done at 10:01. That makes "Now" and "done" look wrong on the road.

Forces: Prototype tier, Skateboard approach, a group of up to 20, phones with patchy signal (saves are blocked offline until #11), and companions who see each other's changes after a refresh (no live sync, spec 0006).

## Requirements

**User stories**:
- As a traveller on a live trip, I want to open the trip and see what's next with a countdown, so I know how much time I have.
- As a traveller, I want one tap to my ticket, the right phone number, and directions for the next thing, so I don't dig through tabs at a station.
- As a member, I want to tick things off (or untick them) for the group, so the day's progress is shared.
- As a member, I want to start a trip early or end it early by hand, so the app matches reality when plans change.
- As a planner, I want items to have an optional end time, so "Now" and "done" are right for long activities.

**Acceptance criteria**:
- **AC-1**: The stage follows spec 0002: `planning` before the start day, `live` from the start day to the end day, `completed` after, India time, and the later of the hand set stage and the date based stage wins. On the Today tab the stage is worked out again on the phone every 30 seconds, so it changes at midnight India time without a reload.
- **AC-2**: The Today status card offers the hand stage action for the current stage: "Start trip now" while planning (sets `live`) and "End trip now" while live (sets `completed`). When the current stage comes from a hand set stage (it's later than the dates alone would give), the card also shows "Undo", which clears it and goes back to the dates. Any member can do this. A toast confirms ("Trip started", "Trip ended", "Back to the dates") and has an Undo action that puts back the previous value. Companions see the new stage after a refresh.
- **AC-3**: A trip that is completed by its dates shows no stage action. Setting the stage to `planning` is rejected with `422`.
- **AC-4**: On a live trip, Today shows in this order: the Next up card, the day's timeline, then a slim status line ("Day 3 of 7" plus the stage actions). Who's going is not on the live Today (it stays on More).
- **AC-5**: Next up is the first entry of the shown day that is not done, in the Plan's timeline order (timed entries by time, then untimed items, then untimed booking rows). Continuing rows ("Staying at Taj", "Day 2 of 3", the middle days of a car rental) are never Next up. The card shows the title, the place, and the time. An upcoming timed entry shows a countdown ("in 2h 15m"). An entry that has started shows "Now" and "started 20m ago", plus a "Then" line with the next timed entry that isn't done and its countdown, when there is one. An untimed entry shows "Any time today".
- **AC-6**: When the shown day has nothing left that isn't done, Next up rolls to the first entry (by the AC-5 order) of the next trip day that has one. It's labelled "Tomorrow" or with its day ("Sat 5 Dec") and shows its countdown when it's timed. When nothing is left in the whole trip, the card says "That's everything planned".
- **AC-7**: The timeline shows the shown day's rows exactly as the Plan does (items, booking rows, continuing rows on top, same order and labels). Done rows are muted with a check mark, and the row that is "Now" is highlighted. Tapping an item row opens the item sheet, and tapping a booking row opens the booking details, as on Plan.
- **AC-8**: Item done rule (this refines spec 0002): a hand mark wins (`doneOverride`). A timed item with an end time is done once its end time has passed. A timed item without an end time stays "Now" from its start until the next timed entry (item or booking row) that starts later on the same day, or until the end of its last day if there is none, and is done after that. An untimed scheduled item is done once its last day is over. A Not scheduled item is never done by the clock. Bookings follow `isBookingPast` from spec 0002 unchanged (clock only).
- **AC-9**: Every item row on Today has a check button that switches the item between done and not done for the whole group. If the new state is what the clock would say anyway, the hand mark is cleared (`null`), so the clock takes over again. Otherwise it is set to `done` or `not_done`. Booking rows have no check button.
- **AC-10**: A "Ticket" button opens the booking details for your next ticket (spec 0002: your earliest booking that isn't past and lists you as a traveller). It's hidden when you have none.
- **AC-11**: A "Call" button (labelled with the contact's name) calls a contact linked to the Next up entry (its booking or item). If there's none, it uses a contact linked to the shown day. When several match, it picks the first in the Contacts section's order (spec 0009). It's hidden when none match.
- **AC-12**: A "Directions" button opens the Next up entry's place in the maps app through `mapsHref` (spec 0006): an item's `place`, or a booking's `from` place (departure, pickup, or the hotel). It's hidden when there's no place.
- **AC-13**: A live day with no rows shows "Nothing planned today" and an "Add to today" button that opens the item sheet on that day. Next up still rolls forward as in AC-6.
- **AC-14**: Live early (started by hand before Day 1): the shown day is Day 1 under the label "Starts Sat 5 Dec", and Next up is Day 1's first entry with its countdown. Once Day 1 arrives, the shown day is simply today.
- **AC-15**: While planning, Today shows the status card ("Starts in 12 days", the dates, "Start trip now", Invite), a Day 1 peek (Day 1's first 3 rows, read only, no checks, with "See full plan" opening Plan), a "Your next ticket" row when you have one (it opens its details), and Who's going.
- **AC-16**: Once completed, Today shows a "Trip finished" card (the dates, "N days", "Ended 4 Mar") with links to Plan and Tickets, "Undo" when the trip was ended by hand, and Who's going. _Replaced by the Summary page (spec 0023). A completed trip no longer shows this card, and Undo for a hand ended trip now lives in Settings._
- **AC-17**: The item sheet has an optional "End time" next to the start time. It's enabled only when a start time is set, and it falls on the item's last day. On a one day item it can't be before the start time ("End time must not be before the start time"). Plan and Today rows show it under the start time as "to 12:30". Clearing the start time clears the end time. Changing the day or the start time keeps the end time's clock time, and saving is refused with that field error if the result breaks the rule.
- **AC-18**: Offline, the check buttons and the stage actions are disabled and show "You're offline. Connect to save.", and Today still shows the data already loaded.
- **AC-19**: Ticking an item a companion has deleted reloads the list quietly (as move and delete do in spec 0006). A signed in non member gets `403`, and an unknown trip or item gets `404`.
- **AC-20**: While items or bookings load, the Next up card and the timeline show skeletons. A failed load shows the app's existing error state with a retry.

## Options considered

### Option 1: Work out Today on the phone from the data already loaded
Today reuses the trip, items, bookings and contacts queries that Plan and Tickets already use, and a pure function picks the shown day, Next up, Then, the ticket, the contact and the directions. The server only gains "set stage" and "set done".

**Pros**: no new read endpoint. The countdown and stage tick locally every 30 seconds with no network. It works from the cache when the signal drops. One function is easy to unit test with a fixed `now`.
**Cons**: the phone loads all of the trip's items and bookings (fine at trip size, but it's the whole list). The rule lives in client code, so a future push reminder (#12) has to import the same shared function on the server.

### Option 2: A server `GET /trips/:id/today` endpoint
The server works out Next up and the rest and returns a ready made card.

**Pros**: one small response, and the logic sits in one place for the future push reminders.
**Cons**: the countdown and "Now" go stale between fetches unless the phone polls. It needs network on the road. It duplicates data the app already caches, and adds a route plus cache invalidation.

### Option 3: Store a "current item" pointer on the trip
Members (or a timer) advance a stored pointer.

**Pros**: everyone sees the same "current" item.
**Cons**: it's a derived value stored, so it goes stale. It needs someone or something to advance it, and it fights the clock based done rule.

## Decision

**Chosen option**: Option 1: work out Today on the phone from the data already loaded.

Today is a pure derivation (`deriveToday`) over the cached trip, items, bookings and contacts, with the done rule in `shared/time.ts`. The server only gains two idempotent "set" endpoints (`stageOverride`, `doneOverride`, idempotent meaning sending the same request twice gives the same result) and an `endTime` item field.

## Rationale

The forces are patchy signal, a countdown that must tick by the second, and data the app already holds. Option 1 is the only one that keeps working offline from the cache and updates locally with no polling. Option 2's main benefit (one shared place for the logic, for #12 push) is kept by putting the rules in `shared/` so the server can import them later. Option 3 stores a derived value, which goes stale the moment the clock and a stored pointer disagree.

Recommended calls made here:
- **Dedicated endpoints for stage and done** (`PUT .../stage`, `PUT .../items/:id/done`) rather than adding them to the existing PATCH bodies. They're single value sets with no date mode or edit clash logic, so a dedicated PUT stays idempotent and simple. Runner up: add the fields to `patchTripInput` and `patchItemInput`.
- **The toggle clears to `null` when it matches the clock**, so marks don't pile up and later date or time edits keep working. Runner up: always store an explicit value.
- **No polling**: companions' ticks show after a refresh or when the tab regains focus, as everywhere else in the app (spec 0006). Runner up: a 60 second `refetchInterval` while Today is live. Revisit with #11 or #12.
- **Ticks every 30 seconds** (`useNow(30_000)`): `formatRelative` rounds down to whole minutes, so 30 seconds keeps it at most half a minute behind. Runner up: 60 seconds, which can lag a full minute.
- **Toast with Undo on a stage change**, matching item delete Undo. Runner up: a confirm dialog, which adds friction to an action that's easy to reverse.

## Feature design

**Data model sketch** (no new collections, no migration; existing items keep `endAt = null`):

| Collection | Field | Type | Change | Privacy |
|---|---|---|---|---|
| `trips` | `stageOverride` | `'live' \| 'completed' \| null` (schema still allows `'planning'`, the API never writes it) | now settable through `PUT /stage` | group |
| `items` | `endAt` | UTC ISO moment, nullable | now set from `endTime` on create and patch. The existing span rules apply (needs `startAt`, not before it, on `endDay ?? startDay` in India time) | public |
| `items` | `doneOverride` | `'done' \| 'not_done' \| null` | now settable through `PUT /done` | group |
| `items` | `updatedAt` | moment | bumped by both new endpoints (last write wins, spec 0002) | n/a |

**State transitions** (effective trip stage, `effective = max(computed, override)`):
- planning → live: the start day arrives, or "Start trip now" (`override = live`).
- live → completed: the day after the end day, or "End trip now" (`override = completed`).
- Undo: `override = null`, so the stage goes back to the dates (completed by hand → live or planning; live early → planning).
- completed by its dates is final unless the dates change (no action is offered).

Item display states on Today: `upcoming` (not started, not done) → `now` (started, not done) → `done`. A hand mark jumps straight to `done` or back to `upcoming`/`now`.

**API surface** (all under the existing session guard and `requireTripMember`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/trips/:id/stage` | PUT | `stageOverride: 'live' \| 'completed' \| null` (req) | `TripView` (with `stage`, `stageOverride`) | member | 422 (`planning` or bad value), 403, 404 |
| `/api/trips/:tripId/items/:itemId/done` | PUT | `doneOverride: 'done' \| 'not_done' \| null` (req) | `ItemView` | member | 404 (item gone or in another trip), 403, 422 |
| `/api/trips/:tripId/items` | POST | adds `endTime: 'HH:mm'` (opt) | `ItemView` with `endAt` | member | 422 `endTime` ("Add a start time first", "End time must not be before the start time") |
| `/api/trips/:tripId/items/:itemId` | PATCH | adds `endTime: 'HH:mm' \| null` (opt) | `ItemView` | member | 422 `endTime`, 404 |

Server item rule (mirrors `server/domain/bookings.ts`): `endAt = endClock ? istMoment(endDay ?? startDay, endClock) : null`, where `endClock` is the new `endTime` if sent, else the old `endAt`'s clock. A cleared `startTime` forces `endAt = null`. The current code that nulls `endAt` on every start or day change (`server/domain/items.ts`) is replaced by this. Date shifts and trims in `reschedule-plan.ts` stay as they are.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Stage (Today) | today, India time | `todayIst(useNow(30_000))` (phone clock, spec 0001) |
| Stage (Today) | effective stage | `tripStage({ startDay, endDay, stageOverride }, now)` on the cached `TripView` |
| Stage actions | which buttons show | effective stage, plus "hand set" = `stageOverride` is set and `tripStage(trip with override null) ≠ effective` |
| Stage toast Undo | previous override | the `stageOverride` held in the mutation's variables before the PUT |
| Shown day | the day the timeline shows | `today` if `startDay ≤ today ≤ endDay`; Day 1 (`startDay`) when live early; none otherwise |
| Timeline rows | rows, order, labels | `layoutPlan(trip, items, bookings)` for the shown day (`src/lib/plan.ts`) |
| Item done / now | done, now flags | `isItemDone(item, now, nextStartAt)` in `shared/time.ts`. `nextStartAt` is the smallest `startAt` greater than the item's own among the same day's timed items and timed booking rows (`timedRows`) |
| Booking done / now | done, now flags | `isBookingPast(booking, now)`. Now = `at ≤ now` and not past |
| Next up | the entry | first row of the shown day by AC-5 order that is not done and not continuing, else AC-6 roll over later days of the same layout |
| Countdown | "in 2h 15m", "started 20m ago" | `formatRelative(entry startAt, now)` |
| Then line | following timed entry | next timed, not done, not continuing row after Next up (same day, then rolling) |
| Roll label | "Tomorrow" / "Sat 5 Dec" | `daysBetween(today, day) === 1` → "Tomorrow", else `formatDayLabel(day)` |
| Day count, "Day 3 of 7" | text | `tripStatusText(startDay, endDay, today)` (existing) |
| Ticket button | the booking | earliest booking with `travellerIds` including session `user.id` and `!isBookingPast` (spec 0002), ordered by `compareBookings` |
| Call button | the contact, the number | `contacts` with `link.kind ∈ {booking,item}` and `link.id =` Next up's id, else `link = { kind: 'day', day: shownDay }`. First by the Contacts section order. `tel:` link from the stored phone (spec 0009) |
| Directions | maps link | `mapsHref(item.place)` or `mapsHref(booking.from)` |
| Check toggle | new `doneOverride` | `clock = isItemDone({ ...item, doneOverride: null }, now, nextStartAt)`. `want = !shownDone`. Send `want === clock ? null : want ? 'done' : 'not_done'` |
| End time field | `endAt` | `endTime` input + `endDay ?? startDay` via `istMoment`. Shown as "to " + `formatTimeIst(endAt)` |
| Offline | disabled state | the existing online status used by the item sheet (`OFFLINE_SAVE`) |

**Key invariants**:
- The API only ever writes `stageOverride` ∈ {`live`, `completed`, `null`}.
- `doneOverride` is only on items. Bookings are never hand marked.
- `endAt` is null whenever `startAt` is null, never before `startAt`, and on the item's last day in India time (existing `span.ts` checks run on the merged item).
- Today stores nothing derived. Next up, now, done and the countdown are worked out on every render from `now` and the cached lists.
- The done rule lives once, in `shared/time.ts`. Plan, Today and later push reminders (#12) all call it.

**Security model**: Trip data stays group level. Any member (owner or editor) can set the stage and tick items. `requireTripMember` gives `403` to a signed in non member and `404` when the trip doesn't exist. Item lookups filter by both `tripId` and `itemId`, so an item from another trip is `404`. `endAt` is already a public field and the public itinerary already copies it, while `stageOverride` and `doneOverride` stay out of the public projection. No regulated data.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: a live trip on Day 2 with a 09:00 breakfast, a 10:00 to 12:30 museum, a 15:00 train and a hotel stay. At 11:00 the museum is Now with "started 1h ago" and "Then: train in 4h"; Ticket opens the train, Call picks the contact linked to the museum, then the day's contact; Directions opens the museum place. Verifies **AC-4**, **AC-5**, **AC-7**, **AC-10**, **AC-11**, **AC-12**
- Done rule (unit, fixed `now`): a timed item without an end time stays not done until the next timed entry's start, or until midnight on its last day if it's the last timed entry; it's done right after. A hand mark wins in both directions, and a booking follows the clock only. Verifies **AC-8**
- Toggle: ticking an item whose clock state is not done sends `done`; ticking it again sends `null`. Ticking a clock done item sends `not_done`. Verifies **AC-9**
- Roll and empty: all of today is done, so Next up is tomorrow's first entry labelled "Tomorrow"; an empty day shows "Add to today"; the last day finished shows "That's everything planned". Verifies **AC-6**, **AC-13**
- Stage: "Start trip now" on a planning trip makes it live and shows Day 1 under "Starts …"; Undo returns to planning; `PUT stage` with `planning` gives 422; a trip completed by its dates shows no action; the stage flips at midnight with a faked clock. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-14**
- Permission: a non member's `PUT /stage` and `PUT /done` give 403; an item id from another trip gives 404; done on a deleted item reloads quietly. Verifies **AC-19**
- End time: saving 12:30 on a 10:00 one day item is accepted and shows "to 12:30"; 09:00 is refused with the field error; clearing the start clears the end; moving the day keeps 12:30. Verifies **AC-17**

## Build plan

Skateboard: the first slice is already a usable road helper on existing data. Each later slice adds one capability that is whole on its own.

1. [x] Change `isItemDone` in `shared/time.ts` to take `nextStartAt` and apply the AC-8 rule (start to next timed start, else end of the last day). Add `src/lib/today.ts` with a pure `deriveToday({ trip, items, bookings, contacts, userId, now })` that returns the stage, shown day, rows with done or now flags, Next up, Then, roll label, ticket, contact and directions. Unit tests with fixed clocks, satisfies **AC-1**, **AC-5**, **AC-6**, **AC-8**, **AC-10**, **AC-11**, **AC-12**, **AC-14**
2. [x] Build the live Today in `src/routes/_app/trips/$tripId/index.tsx`: the Next up card (countdown in `text-data-xl`, Ticket, Call, Directions), the timeline built from `TimelineRow` with the Now highlight and done marks, the slim status line, the empty day card with "Add to today", skeletons and the error state. `useNow(30_000)`. Rows open the item sheet and booking details. Plan rows also use the new done rule, satisfies **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-10**, **AC-11**, **AC-12**, **AC-13**, **AC-14**, **AC-20**
3. [x] Add `PUT /api/trips/:tripId/items/:itemId/done` (`server/routes/plan.ts`, `server/items/items.ts`, input schema in `shared/schema/item-api.ts`) and the check button with the clear to clock toggle. Offline it's disabled, and a 404 reloads quietly, satisfies **AC-9**, **AC-18**, **AC-19**
4. [x] Add `PUT /api/trips/:id/stage` (`server/routes/trips.ts`, `server/trips/trips.ts`, `shared/schema/trip-api.ts`). Add the status card actions with the hand set detection, the toast with Undo, and the planning layout (Day 1 peek, your next ticket, Who's going) and completed layout ("Trip finished" card, links, Undo), satisfies **AC-1**, **AC-2**, **AC-3**, **AC-15**, **AC-16**, **AC-18**, **AC-19**
5. [x] Add item end time: `endTime` in `itemFieldShape` and `createItemInput`, a server rule that keeps the end clock and recomputes it like bookings, the "End time" field in `src/components/item-sheet.tsx` (`ItemFormValues`, `formFromItem`, `fieldsFromForm`, `checkItemForm`), and "to 12:30" in `TimelineRow`, satisfies **AC-8**, **AC-17**
6. [x] Tests and route checks: extend `tests/helpers.test.ts` (done rule), add `tests/today.test.ts` (`deriveToday`), and add `scripts/check-today.ts` (stage and done endpoints: 403, 404, 422, idempotent repeat), satisfies **AC-2**, **AC-3**, **AC-8**, **AC-9**, **AC-17**, **AC-19**

## Consequences

**Positive**:
- Today works from the cache with weak signal, and the countdown is always current with no polling.
- One done rule in `shared/` serves Plan, Today and later push reminders (#12).
- No migration. Old items without an end time get a sensible "Now" through the fallback.

**Negative / tradeoffs**:
- Companions' ticks and stage changes only show after a refresh or when the tab regains focus. Two people ticking the same item at once means the last write wins.
- The fallback can keep an item "Now" for a long time when the next timed entry is hours later (a 09:00 breakfast with nothing until 19:00 stays Now all day). People fix that by adding an end time or ticking it.
- Ticks and stage changes need signal until #11 adds queued saves.
- The phone loads every item and booking of the trip to build Today. That's fine at trip size (hundreds, not thousands).

**Neutral**:
- This refines the spec 0002 item done rule (no end time no longer means done at start). Spec 0002 is updated to point here.
- Who's going leaves the live Today. It stays on More, and on planning and completed Today.

## Follow-up

- [ ] #12 Reminders & notifications should import `isItemDone` and `deriveToday`'s Next up logic from `shared/`, not reimplement them. Moving `deriveToday` from `src/lib/` to `shared/` then is a small, safe move.
- [ ] #11 Install & offline use: queue the done and stage PUTs (they're idempotent sets, so safe to replay) and revisit polling for live trips.
- [x] #18 Completed trip summary replaces the AC-16 "Trip finished" card.
- [ ] The scope's Deferred item "Item end time" is delivered by this spec and can be removed there.
- [ ] Root `AGENTS.md` is still missing (feature #2, `/audit`). Specs remain the stack's source of truth until then.
