# 0023. Completed trip summary

**Date**: 2026-12-19
**Status**: In Progress

## Summary

When a trip is over, it opens on a Summary page instead of dropping you into the Album. The page recaps the trip: how many days, places and bookings, who went, your favourite photos, how much was spent by category, and who owes whom. It adds no new server code and no new stored data. Everything is worked out on the phone from what is already saved, so it also works with no signal. Your photos on it stay private to you.

## Context

A trip moves from planning to live to completed (spec 0010). Today a completed trip has nothing of its own. The bare trip address sends you to the Album, the tab bar shows only Album and Itinerary, and the small "Trip finished" card that spec 0010 described is gone. The scope promises a page for the end of a trip: the album cover, highlights, total spent by category and the final settle up.

Everything such a page needs already exists. The trip view has the dates, companions and currency. The itinerary has the places. The money answer has every expense and payment, and `shared/spend.ts` and `shared/balances.ts` already total them and work out who owes whom. Your own photos, hearts and album cover are in the phone's database (specs 0016 and 0022). The page is a way to read these together, not new data.

Two privacy facts shape it. Money is group data, so every companion sees the same totals. Photos are private to each person (spec 0022), so the photos on the page are always your own, and one person's summary never shows another person's photos.

## Requirements

**User stories**:
- As a traveller, I want one page that recaps the trip when it ends, so I see how it went without opening five tabs.
- As a group member, I want to see the total spent, the spending by category and who still owes whom, so the group can settle up.
- As a person with an album, I want my favourite photos on the recap, so it feels like my trip and not a spreadsheet.
- As someone with no signal, I want the page to open anyway, so I can show it on the way home.

**Acceptance criteria**:

*Where it lives*
- **AC-1**: A completed trip has a Summary page at `/trips/$tripId/summary`. The bare trip address (`/trips/$tripId`) opens it for a completed trip, and opens Plan for any other stage.
- **AC-2**: The trip's tab list for a completed trip is Summary, Album, Itinerary, in that order, on the phone bar and the laptop sidebar (one list, spec 0018). Settings stays behind the dots menu.
- **AC-3**: Opening `/summary` for a trip that is not completed (planning, live, or taken back by changing the dates) goes to Plan, replacing history.
- **AC-4**: If the trip was ended by hand and its dates are not over, the page shows one small line: "You ended this trip early." with a link to Settings, where the existing "Follow the trip dates" action undoes it. No stage action is added to the summary itself.

*What it shows, top to bottom*
- **AC-5**: The top shows the trip name, its dates, and the trip cover as on the Trips screen, then the words "N days" (for example "7 days").
- **AC-6**: "Trip in numbers" shows: days, different places, bookings and companions. A tile for places or bookings is left out when its count is 0. Days and companions are always shown. Days is the number of days from the start day to the end day, inclusive.
- **AC-7**: Different places is the count of distinct place names across the trip's itinerary items, ignoring capital letters and extra spaces. An item with no place counts for nothing. It does not depend on items being ticked done.
- **AC-8**: Who's going shows every current companion by name with their avatar, and you marked "(you)".
- **AC-9**: Your photos shows up to 6 photos you marked with a heart in this trip's album, in the album's own order. Tapping one opens it in the Album viewer. If you hearted none but chose an album cover, it shows that cover alone. If you have photos but no hearts and no cover, it shows a link "Open your album". If you have no photos, it shows a link "Add photos to your album".
- **AC-10**: Money shows the total spent, the spending by category (only categories with spending, largest first), and who owes whom as short lines like "Ravi pays Asha ₹1,200". When every balance is zero it says "All settled up". All amounts use the trip's currency. A link "Open Money" goes to the Money tab.
- **AC-11**: When the trip has no expenses at all, the Money part is left out entirely. No empty box.
- **AC-12**: Two links sit at the bottom: "Open the album" and "Open the itinerary".

*Privacy, offline and states*
- **AC-13**: Photo content on the page comes only from the phone's own database. No photo, heart, cover or count is sent in any request, and the page adds no server call, table or field. Another companion's summary never shows your photos.
- **AC-14**: With no signal the page shows whatever was saved on the phone. A part whose data is not saved (for example Money never opened on this phone) is left out rather than showing an error or a spinner.
- **AC-15**: No part flashes empty then fills. A part appears only when its data is ready, and the page keeps its place while others arrive.
- **AC-16**: A former companion's name on a payment shows as it does on the Money tab ("Someone who left" if unknown).
- **AC-17**: The page works from 360px wide up, reads in light and dark, every link is at least 44px high with a visible focus ring, headings go in order, and amounts and counts are text, not only colour.

## Options considered

### Option 1: A Summary page worked out on the phone

A new route and a few small pure functions that read the saved trip, items, bookings, money and your photos, and compute the recap. No server change.

**Pros**:
- No new API, table, index or deploy risk. Nothing to keep in step with the database.
- Works offline for free, because it reads what the app already saved.
- Reuses the totals and balance rules that the Money tab already trusts, so the two can never disagree.
- Your photos never need to be sent anywhere to appear.

**Cons**:
- The recap is only as fresh as the phone's saved data (the 2 minute sync).
- If a number is wrong it is wrong on the phone, so the rules need good tests.

### Option 2: A server endpoint that returns the summary

A `GET /trips/:id/summary` that totals everything in the database.

**Pros**:
- One answer, always current.

**Cons**:
- A new route, a new response type, and a second place that must match the Money rules.
- Does not work offline unless saved, and cannot include your photos anyway (they are private to the device and the account).
- More to build and test for a screen made of data the phone already has.

### Option 3: Put the recap at the top of the Album tab

No new page, just a header above your photos.

**Pros**:
- Fewest screens.

**Cons**:
- Mixes shared money with your private album on one screen, and pushes your photos down.
- The Album tab is already busy (grid, footer, export).

## Decision

**Chosen option**: Option 1: A Summary page worked out on the phone

Add a Summary page for completed trips that reads saved data and computes the recap on the phone, with no server change.

**Implementation skills**: none needed (no database or new tool work).

## Rationale

The data already exists on the phone and the Money tab already has the rules for totals and balances, so Option 1 adds the least and breaks the least. It also fits two settled rules in this project: plan data is read online but saved for offline use (spec 0011), and photos stay private to the person (spec 0022), which rules out a server built summary for the photo part. Option 3 was tempting for its size but would put group money next to private photos.

Two small calls were mine. First, the Summary becomes a real tab for finished trips (Summary, Album, Itinerary). Without a tab, once you opened the Album there would be no way back to the recap. This slightly extends spec 0018, which listed only Album and Itinerary for finished trips. The runner up was a "Back to summary" link inside the Album, which is easy to miss. Second, "Undo" stays in Settings where spec 0018 already put it, with a one line pointer on the summary, instead of duplicating a stage action in two places.

## Feature design

**Data model sketch**: none. No new collection, field, index or Dexie table. The page reads existing data only: the trip view, the items list, the bookings list, the money answer and your device photos and album row.

**State transitions**: none of its own. The page follows the trip stage (spec 0010): it shows when the stage is `completed` and goes to Plan otherwise.

**API surface**: none new. It reads these existing queries and device tables:
| Read | From | Used for |
|---|---|---|
| Trip view | `tripQuery` (`GET /trips/:id`) | name, dates, cover, currency, members, stage, stage override |
| Items | `itemsQuery` | distinct places |
| Bookings | `bookingsQuery` | bookings count |
| Money | `moneyQuery` (`GET /trips/:id/money`) | expenses, payments, former members |
| Your photos | device table `photos` (live) | hearted photos |
| Your album | device table `albums` | album cover id |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Header | Trip name, dates, cover, "N days" | `TripView` name, startDay, endDay, cover; days from `dayRange(startDay, endDay)` in `shared/time.ts` (India time days, inclusive) |
| Numbers | Different places | distinct lower cased, trimmed `place.name` of the trip's items |
| Numbers | Bookings | length of `bookingsQuery` data |
| Numbers / Who's going | Companions | `TripView.members` (current members only) |
| Who's going | "(you)" marker | the signed in user id from the route context |
| Photos | Hearted photos, order | device `photos` for the signed in user and this trip where `favorite` is true, ordered by `comparePhotos` (the album's order), first 6 |
| Photos | Fallback cover | device `albums.coverPhotoId` for the user and trip, then the matching photo row |
| Money | Total spent | `totalSpent(expenses)` in `shared/spend.ts` |
| Money | Spend by category | `spentByCategory(expenses)`, labels from `SPEND_LABELS`, zero categories dropped, sorted by amount descending |
| Money | Who owes whom | `suggestedPayments(balances(expenses, settlements))` in `shared/balances.ts` |
| Money | Names | `TripView.members` name, else `formerMembers` name, else "Someone who left" (same rule as the Money tab) |
| Money | Currency format | `formatMoney(amount, trip.currency)` in `src/lib/money.ts` |
| Stage pointer | "You ended this trip early." | `TripView.stageOverride === 'completed'` and the date based stage is not completed (spec 0010 `handSet` rule) |

**Key invariants**:
- The totals and "who owes whom" always come from the same shared functions the Money tab uses. The page never has its own copy of that maths.
- The page never writes anything.
- No photo, heart, cover or count leaves the phone because of this page.

**Security model**: reading is allowed to any member of the trip, as for every other trip screen. Money is group data, so every member sees the same figures. Photos on the page come only from the signed in person's own device rows, keyed by account (spec 0016, AC-23). A person who has left the trip loses access to the page like any trip screen.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: a completed trip with items, bookings, expenses and hearted photos shows every part with the right numbers, verifies **AC-1, AC-5 to AC-10**
- Rules: places are counted once across spellings ("Taj Mahal", " taj mahal "), days are inclusive, zero tiles are hidden, categories sort largest first, verifies **AC-6, AC-7, AC-10**
- Money: balances match the Money tab for the same expenses, and a settled trip says "All settled up", verifies **AC-10**
- No spending: the Money part is absent, verifies **AC-11**
- Photos: six hearted photos show in album order, none hearted shows the cover, none at all shows the add link, verifies **AC-9**
- Stage: a live trip opening `/summary` lands on Plan; a hand ended trip shows the early end line, verifies **AC-1, AC-3, AC-4**
- Offline: with no network and Money never saved, the page opens without the Money part, verifies **AC-14**
- Privacy: nothing in any request carries a photo fact, verifies **AC-13**

## Build plan

Approach: Skateboard (the project default). The first slice is a Summary page that opens for a finished trip with the header and numbers; money and photos are added next.

1. [x] Pure rules in `src/lib/summary-rules.ts` with tests in `tests/summary-rules.test.ts`: distinct places, inclusive day count, tile list (hide zero places and bookings), category rows sorted and labelled, payment lines, hearted photo pick with the cover fallback, satisfies **AC-6, AC-7, AC-9, AC-10, AC-11**
2. [x] The route `src/routes/_app/trips/$tripId/summary.tsx`, the bare trip address now sending a completed trip to it, the Plan redirect for other stages, and Summary added first in the finished trip tab list in `src/lib/trip-nav.ts`, satisfies **AC-1, AC-2, AC-3**
3. [x] Header, Trip in numbers, Who's going and the two bottom links, satisfies **AC-5, AC-6, AC-8, AC-12**
4. [x] The early end line for a hand ended trip, with the Settings link, satisfies **AC-4**
5. [x] The Money part: total, categories, who owes whom, hidden when there are no expenses or no saved data, satisfies **AC-10, AC-11, AC-14, AC-16**
6. [x] The Your photos part from the phone's own database, with the fallbacks and the tap to open in Album, satisfies **AC-9, AC-13**
7. [x] Loading and offline behaviour (no flashing parts), 360px, light and dark, focus and 44px targets, satisfies **AC-14, AC-15, AC-17**. Done by reading the code: each part waits for its data, links use `min-h-11`, headings run h1 then h2. A look on a real 360px phone is still to do
8. Update the scope and tidy the old wording in specs 0010 (AC-16 "Trip finished" card) and 0018 (finished trip tabs), satisfies **AC-1, AC-2**

## Consequences

**Positive**:
- A finished trip finally has a place of its own, and the group sees the settle up in one glance.
- No server, database or deploy risk, and it works offline.
- The Money rules stay in one place.

**Negative / tradeoffs**:
- The recap is as fresh as the phone's saved data, so a companion's late expense can take up to the 2 minute sync to appear.
- The finished trip bar goes from two tabs to three, which uses a little more of the 360px bar.
- The page shows different photos to different people on purpose. Two companions looking at the same screen will see different "Your photos".

**Neutral**:
- Spec 0010's AC-16 "Trip finished" card and spec 0018's finished trip tab list become out of date and are tidied in the last build task.
- Sharing or exporting the summary is not part of this. The shareable link and PDF (scope #19 and #20) are separate.

## Follow-up

- [ ] Decide later whether the summary itself should be shareable (it would need a public safe version with no money and no photos). It belongs with #19.
- [ ] If people want year in review style highlights (longest day, most photographed day), add them as a new feature once real trips exist.
