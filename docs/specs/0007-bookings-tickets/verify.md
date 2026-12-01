# Verify: Bookings & tickets · spec 0007 · updated 2026-12-01
_Steps derived from spec 0007 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._
_This pass covers bookings without files (build plan steps 1 to 4). File steps (AC-7, AC-8, AC-9, file parts of AC-10 and AC-15) get added when steps 5 and 6 are built._

## UI / manual
Use a trip from 20 to 24 Dec with two members (A and B). Run `pnpm dev`, sign in as A.

- [ ] Open a trip with no bookings, Tickets tab → skeleton while loading, then "No bookings yet" with "Add your first booking" → AC-15
- [ ] Tap Add booking → a grid of 7 types (Flight, Train, Bus, Hotel, Car rental, Event, Other) → AC-3
- [ ] Pick Flight → form shows From and To, Departs and Arrives groups, time fields labelled "India time", flight fields (Airline, Flight number, terminals, Gate, Class), Price in the trip currency, Travellers with both members ticked → AC-3, AC-5
- [ ] Pick Hotel → place labelled "Hotel" with Address and Maps link, groups "Check in" and "Check out", Room type and Guests. Pick Car rental → "Pickup" and "Drop off". Pick Event → a Venue field and no From and To → AC-3
- [ ] Flight: leave Title empty, From "Bengaluru", To "Goa" → hint says Leave empty for "Bengaluru to Goa"; save → booking is titled "Bengaluru to Goa" → AC-4
- [ ] Try saving with: end day before start day, end time without start time, end time 09:00 before start 10:00 on the same day, Guests "40" on a hotel, price "1.234", all travellers unticked → each error shows next to its own field, all at once → AC-4, AC-5
- [ ] Add: a flight on 20 Dec 18:00 with PNR "X7K2PQ" and seat 14C for A and B; a hotel 21 to 24 Dec checking in 14:00 at "Taj"; a train on 27 Dec (outside the trip) → Tickets shows the flight under Next up as a big ticket, the hotel under Later, the train under "Outside trip dates" → AC-1, AC-4
- [ ] On the Next up card tap the copy button → "Copied" toast, the PNR is on the clipboard → AC-6
- [ ] Tap the hotel row → details sheet shows every filled field with its label, travellers' names, Edit and Delete → AC-6
- [ ] Edit the flight to only A as traveller; turn on "Only mine" while signed in as B → the flight disappears and Next up becomes the next booking B travels on; reload → "Only mine" is still on; sign in as A on the same device → it is off for A → AC-2
- [ ] Edit a booking: change only the start day → the clock time stays; the type cannot be changed in the form → AC-6
- [ ] Give the flight a price of 4500 → details show "INR 4,500"; then try to change the trip currency in trip details → refused, "The currency is locked once a cost is entered" → AC-12
- [ ] Open the hotel's edit sheet as A; as B (another browser) delete the hotel; as A tap Save → "Someone deleted this booking" with "Save as new" and "Discard"; Save as new creates it again → AC-14
- [ ] Delete a booking → "Delete {title}?" confirm; confirm → it is gone for both members after a reload → AC-10
- [ ] Turn the network off (DevTools offline) → Add, Save, Edit and Delete are disabled and "You're offline. Connect to save." shows → AC-15
- [ ] Plan tab: 20 Dec shows the flight at 18:00 with the plane icon among items by time; 21 Dec "Check in · Taj" at 14:00; 22 and 23 Dec "Staying at Taj" (All day) at the top; 24 Dec "Check out · Taj"; the 27 Dec train is not in the Plan; the rows have no drag handle or menu; tapping one opens its details sheet → AC-11
- [ ] Plan: a car rental 20 to 22 Dec with drop off at 18:00 → "Pickup · …", "Car rental · …", "Drop off · …" at 18:00; a two day bus shows "Day 2/2" on its second day → AC-11

## Value sourcing
- [ ] Order: two untimed bookings on the same day sort as if at noon India time; a 09:00 booking that day comes before them, a 13:00 one after → AC-1
- [ ] Past: a booking that ended an hour ago (by the device clock) goes under "Past · N", folded until tapped → AC-1
- [ ] Traveller names: remove member B from the trip → B's name no longer shows on any booking, and a booking only B travelled on now lists everyone → AC-5
- [ ] Times: enter 23:30 on 20 Dec → it shows 23:30 on 20 Dec, not on the 21st (stored as 18:00 UTC) → AC-3

## Commands
- [x] `pnpm typecheck` → no errors
- [x] `pnpm test` → all pass, including `tests/bookings.test.ts` → AC-1, AC-4, AC-6, AC-11
- [x] `pnpm check:bookings` → "All 10 booking route checks passed." → AC-1, AC-4, AC-5, AC-6, AC-10, AC-12, AC-13, AC-14

## Acceptance-criteria coverage
- AC-1 Tickets groups and order: UI steps 7, value sourcing 1 and 2, unit tests, route check
- AC-2 Only mine: UI step 10
- AC-3 type grid and per type form: UI steps 2 to 4, 7, value sourcing 4
- AC-4 rules and the 201st booking: UI steps 5, 6, 7, unit tests, route check
- AC-5 travellers: UI steps 3, 6, value sourcing 3, route check
- AC-6 details, copy, edit: UI steps 8, 9, 11
- AC-7, AC-8, AC-9: not built yet (file storage, steps 5 and 6)
- AC-10 delete confirm and record cascade: UI step 14, route check (stored file removal comes with steps 5 and 6)
- AC-11 Plan rows: UI steps 16, 17, unit tests
- AC-12 currency lock: UI step 12, route check
- AC-13 access: route check
- AC-14 clash and idempotent create: UI step 13, route check
- AC-15 loading, empty, offline: UI steps 1, 15 (the "File storage isn't set up yet" toast comes with steps 5 and 6)
