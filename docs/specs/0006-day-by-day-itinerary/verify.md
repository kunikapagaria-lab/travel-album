# Verify: Day by day itinerary · spec 0006 · updated 2026-12-01
_Steps derived from spec 0006 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
Use a trip with two members (A and B) whose dates include today, on a phone width window (390px) unless a step says otherwise.

- [ ] Open the trip's Plan tab → one section per trip date ("Day 1 · Sun 29 Nov" style), a "Not scheduled" section after the last day, a row of day chips at the top → AC-1
- [ ] While the trip is live, reload Plan → it opens scrolled to today's section, today's chip is teal and says "Today" → AC-1
- [ ] Tap a later day's chip → the page jumps to that day; scroll down → the day header sticks under the chips, and the chip of the day in view turns teal → AC-1
- [ ] On one day add a 13:00 item, a 09:40 item and two untimed items → order is 09:40, 13:00, then the untimed ones in the order added; times read as India time → AC-2, AC-3
- [ ] Add an item on day 2 that runs to day 4 → it shows on day 2 normally, and on days 3 and 4 as "Day 2/3" and "Day 3/3" (a screen reader hears "Day 2 of 3"), with no drag handle there → AC-2
- [ ] Tap "+" on a day → the sheet opens with that day filled in; save with only a title → it appears at the end of that day's untimed items → AC-3
- [ ] Try to save with an empty title → "Give it a title" under the field, nothing saved → AC-12
- [ ] Edit a 09:30 item and change only its day → it moves to the new day still at 09:30 → AC-4
- [ ] Edit a 3 day item and move its first day forward by one → it still spans 3 days; move it so it would end after the trip → "The last day can't be after the trip ends" under Last day → AC-4
- [ ] Set an item to "Not scheduled" → it moves to the Not scheduled section and loses its time → AC-4
- [ ] Delete an item from its menu → it disappears at once and "Item deleted · Undo" shows for about 6 seconds; tap Undo → it is back in the same place → AC-5
- [ ] Drag an untimed item by its handle above another (touch and mouse) → the new order shows at once and stays after a reload; timed items have no handle → AC-6
- [ ] With the keyboard: Tab to a handle, Space, Arrow Up, Space → the item moves up one, and a screen reader announces pick up, move and drop → AC-6
- [ ] Tap an item's place name with no link → Google Maps opens searching "name, address"; with a pasted https link → that link opens → AC-7
- [ ] Paste `http://example.com` as the Maps link and save → "Paste a link that starts with https://" under the field → AC-7
- [ ] Tap a day's pencil, set a title and a note → the title shows in the header (globe mark in the sheet), the note under it; clear both and save → both gone → AC-8
- [ ] In the item sheet pick Category → New category, add "Nightlife" with an icon → it's selected, and B sees it in their list after reloading; add " nightlife " again → "There's already a nightlife category" → AC-9
- [ ] In More → Trip details change the currency to USD, then add a rough cost of 12.5 to an item → it shows "about USD 12.50"; try changing the currency again → "The currency is locked once a cost is entered" under Currency → AC-10
- [ ] A adds an item; B switches to another app and back (or reloads) → B sees it → AC-11
- [ ] Sign in as someone not in the trip and open `/trips/<id>/plan` → "You're not in this trip" screen → AC-13
- [ ] A opens an item's sheet, B deletes that item, A taps Save → "Someone deleted this item" with Save as new and Discard; Save as new creates it again → AC-14
- [ ] B deletes an item A is about to drag; A drags it → no error toast, the list reloads quietly → AC-14
- [ ] A brand new trip's Plan → "Start the plan" empty state with "Add your first plan" (opens the sheet on day 1); an empty day says "Nothing planned yet" → AC-15
- [ ] Turn the network off → "You're offline. Connect to save." shows, Add and drag handles are disabled → AC-15
- [ ] Check the Plan tab in light and dark, at 390px, 1024px and 1440px → sticky bars run edge to edge, nothing overlaps or clips → AC-1

## Commands
- [ ] `pnpm typecheck` → no errors → all
- [ ] `pnpm test` → all pass, including `tests/items.test.ts` (times, Maps links, schemas, patch rules, order keys, layout, form helpers) → AC-2, AC-4, AC-6, AC-7, AC-12
- [ ] `pnpm check:items` → "All 14 itinerary route checks passed" against a throwaway database, which it drops → AC-3 to AC-10, AC-12, AC-13, AC-14, AC-16
- [ ] `pnpm check:trips` → still passes with the currency field added → AC-10

## Value sourcing (each value's source, including the edge that breaks if it is wrong)
- [ ] List of days comes from the trip dates: change the trip to 3 days with "Keep items on their dates" → only 3 day sections; items from removed days are under Not scheduled → value: days of the trip
- [ ] "Day N" is the 1 based position: the first trip date is "Day 1" → value: Day N
- [ ] Today uses India time: with the device clock set to 23:30 UTC (05:00 next day in India), the "Today" chip is the India date → value: today
- [ ] startAt is built in India time: set 01:00 on a day → the stored `startAt` is the previous UTC day at 19:30, and it shows under the chosen day → value: startAt on create
- [ ] Changing only the day keeps the clock time: 09:30 item moved two days → still 09:30 → value: startAt on patch
- [ ] Moving the first day of a span moves its last day by the same amount → value: endDay on patch
- [ ] A new untimed item goes after the last item of its day, including after Undo of an older item → value: sortKey on create
- [ ] A move with stale neighbours (B reorders in between) still saves and places the item at the end of the day → value: sortKey on move
- [ ] Category name and icon come from the trip's categories; an item whose category id is unknown shows the fallback circle and no name → value: category shown
- [ ] Rough cost uses the trip currency: switch a cost free trip to EUR → costs show "EUR" → value: rough cost
- [ ] Undo restores every field from the item as it was when deleted (title, day, time, place, notes, tip, cost, order) → value: Undo
- [ ] Maps link: pasted link wins, else the search uses name and address → value: maps URL
- [ ] Currency lock reads any item with a cost in this trip, not other trips → value: currency lock
- [ ] Category limit and duplicate check read the trip's own categories → value: category add

## Acceptance criteria coverage
- AC-1 … UI steps 1, 2, 3, 25 · AC-2 … UI 4, 5; `pnpm test` · AC-3 … UI 4, 6; `check:items` · AC-4 … UI 8, 9, 10; `check:items` · AC-5 … UI 11; `check:items`
- AC-6 … UI 12, 13; `pnpm test`; `check:items` · AC-7 … UI 14, 15; `pnpm test`; `check:items` · AC-8 … UI 16; `check:items` · AC-9 … UI 17; `check:items` · AC-10 … UI 18; `check:items`; `check:trips`
- AC-11 … UI 19 · AC-12 … UI 7; `pnpm test`; `check:items` · AC-13 … UI 20; `check:items` · AC-14 … UI 21, 22; `check:items` · AC-15 … UI 23, 24 · AC-16 … `check:items`
