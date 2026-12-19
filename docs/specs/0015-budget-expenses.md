# 0015. Budget and expenses

**Date**: 2026-12-02
**Status**: Accepted

## Summary

Each trip gets a Budget page, reached from a row in More, with three tabs. Expenses is where anyone logs what they paid and who shares it, in a few taps. Budget shows what the owner planned against what the group has spent, by category. Settle up shows the fewest payments that make everyone even, and lets you record each payment as it happens. Trip Album never moves money: it only keeps the record and the arithmetic. Everything except setting the budget works offline.

## Context

Spec 0002 already fixed the money rules for the whole app: amounts are decimal strings with two decimals, sums go through `big.js` helpers (never ordinary number maths), a trip has one currency from a list of two decimal currencies and that currency locks once any money exists, and equal splits are stored as per person shares so a later joiner never changes an old expense. It also reserved the shapes: `trips.budget`, an `expenses` collection and a `settlements` collection, with their indexes and a fixed category list (stay, travel, food, activities, shopping, other).

What is still undecided is everything a person touches: where Budget lives in a trip whose bar already holds six pills, how fast an expense can be logged, who may change money records, how the group's balances are worked out and shown, how people who left the trip are handled, and how it behaves offline. The app is a mobile first PWA (a web app you install on your phone), up to about 20 people share a trip, and one person builds it at Prototype tier, so reusing the patterns from Packing (0013) and the offline queue (0011) beats inventing new ones.

Money is the first data here that people can dispute. A mistaken tick on a packing list costs nothing; a changed share costs someone rupees. That is why this feature, unlike Packing, restricts who may change a record.

Prerequisites all exist: sign in (0004), trips and members (0005), the data model and money helpers (0002), the offline queue and sync (0011), and the trip bar with its More page (0008, 0009).

## Requirements

**User stories**:
- As a traveller, I want to log an expense in a few taps, so I do it on the spot and not from memory later.
- As the person who paid, I want to say who shares the cost (everyone, a few people, or exact amounts), so nobody owes the wrong amount.
- As the trip owner, I want to set a budget for the trip and for each category, so the group can see how it is going.
- As a traveller, I want to see planned against spent by category, so I know where the money went.
- As a traveller, I want to see who owes whom as the fewest payments, and record each payment, so the trip ends with nobody owing anything.
- As a traveller with patchy signal, I want to log expenses and payments offline and trust they sync later.

**Acceptance criteria**:

*Where it lives*
- **AC-1**: The More page gets a "Budget" row that opens `/trips/$tripId/budget`. It is there in every trip stage. The page has three tabs: "Expenses" (the default), "Budget" and "Settle up". The trip bar is unchanged. The page header shows the trip currency.

*Expenses tab*
- **AC-2**: The Expenses tab shows "Total spent" (the sum of every expense) and lists expenses grouped by day, newest day first, newest first inside a day. A row shows the title, a category icon and label, the amount, and "Paid by <name>" with "split <N> ways" (or "split by amount"). A person who has left the trip shows by the name saved when they left. An empty list shows "No expenses yet", "Log what you pay for and who shares it". Loading shows skeleton rows; a failed load shows the error state with Retry.
- **AC-3**: A "Log expense" button opens a sheet. Fields: Amount (required, focused first), Category (required, default "Food"), Title (optional, up to 120 characters; blank saves as the category label, for example "Food"), Day (default today in India time when that day is inside the trip dates, else the trip start day; any valid day is allowed, including before or after the trip), Notes (optional, up to 1000), and a "Split" section. Saving with only an amount and the defaults is enough.
- **AC-4**: The Split section defaults to "Paid by you, split equally among everyone on the trip now". "Change split" lets you pick who paid (any current member), choose which current members share (at least one), and switch to "Exact amounts", where each sharer has an amount field and the sheet shows how much is still unassigned. Saving is refused unless the amounts add up to the total exactly.
- **AC-5**: An equal split divides the amount among the chosen people in the order they are listed (trip member order), in whole cents. Any leftover cents go one cent at a time to the earliest listed people (100.00 among three gives 33.34, 33.33, 33.33). The result is stored as per person shares (spec 0002).
- **AC-6**: Amounts are money: more than 0, at most 9 digits before the decimal point, and at most 2 decimals. "100" and "100.5" are accepted and saved as `100.00` and `100.50`. Zero, negative, too many decimals or text is refused with a message under the field.
- **AC-7**: Tapping a row opens the expense. Anyone on the trip can read it. Edit and "Delete expense" appear only for the person who logged it and the trip owner; everyone else sees it read only. Editing sends only the fields you changed. Changing the amount of an equal split recalculates the shares; changing the amount of an exact split needs new exact shares, and the sheet says so.
- **AC-8**: "Delete expense" deletes at once and shows a toast "Expense deleted" with "Undo" for about 6 seconds. Undo creates it again with the same id and fields. Deleting an expense that is already gone just refreshes the list.

*Budget tab*
- **AC-9**: The Budget tab shows, for the whole trip and for each of the six categories, "Spent" (the sum of expenses in that category), "Budget" (the amount the owner set) and, where a budget exists, "Left" or "Over by" with a bar. Over budget is shown by the words "Over by" and an icon, never by colour alone. A category with spending and no budget shows "Spent" and "No budget set". With no budget at all the tab still shows spent by category and, to the owner only, a "Set budget" prompt.
- **AC-10**: The owner has "Set budget": a sheet with an optional trip total and an optional amount for each category. An empty field means not set. The total and the category amounts do not have to add up. The budget is online only: offline it shows the existing "needs a connection" message and saves nothing. Non owners cannot set it (`403`).
- **AC-11**: Planned means only the budget the owner typed, and Spent only logged expenses. Item estimated costs and booking prices are never added into either. Amended 2026-12-20 after a review found the page looked wrong: the Budget tab now also shows, for information, "Booked ₹X" under each category (booking prices by type: flight, train, bus and car rental under Travel, hotel under Stay, event under Activities, other under Other) and one line "Booked ₹X · Planned in the itinerary ₹Y" under the trip total, saying nothing is counted twice (`src/lib/booked-rules.ts`).

*Settle up tab*
- **AC-12**: Each person's balance is the total they paid, minus their shares, plus the payments they made, minus the payments they received. It is worked out when needed and never stored. The tab opens with "You are owed ₹X", "You owe ₹X" or "You are all settled up".
- **AC-13**: "Suggested payments" lists the fewest payments that bring every balance to zero, each as "<name> pays <name> ₹X". The list is worked out the same way on the phone and in any test: repeatedly match the person who owes the most with the person owed the most, the larger one carrying the rest; ties break by user id. Everyone on the trip now and everyone who left with a non zero balance takes part. When every balance is zero it says "Everyone is settled up".
- **AC-14**: "Mark paid" on a suggested payment opens a sheet prefilled with the suggested amount (editable, more than 0) and saves a settlement from the payer to the receiver. It shows at once, and the balances and suggestions update. The button is offered only to the payer, the receiver and the trip owner. Paying more or less than suggested is allowed; the suggestions recalculate from the new balances.
- **AC-15**: "Payments recorded" lists settlements newest first ("<name> paid <name> ₹X", with the date). A recorded payment can be deleted by the payer, the receiver, whoever recorded it and the trip owner, with the same Undo as AC-8. Deleting it puts the balances back.
- **AC-16**: A person who has left the trip can still owe or be owed. Their suggested payments show under their saved name; they cannot record anything, so the trip owner records on their behalf.

*Rules, limits and access*
- **AC-17**: Each trip holds at most 1000 expenses and 500 settlements. Going over answers "This trip already has 1000 expenses" or "This trip already has 500 payments recorded" (`409`).
- **AC-18**: Every member (and only members) can read the budget, every expense and every settlement of the trip: a non member gets `403`, a missing trip `404`, an expense or settlement id from another trip `404`. Changing an expense by someone who is not the logger or the owner answers `403` with "Only whoever logged it or the trip owner can change this". Money is never in the shared public itinerary, the invite preview, a reminder or a notification.
- **AC-19**: The people on an expense are checked when you save: the payer and every sharer must be current members. When you edit other fields of an expense that already names someone who has since left, that person may stay; adding a new person who is not a current member is refused with "That person is not on this trip". A settlement's payer and receiver may be current or former members, must differ, and the caller must be the payer, the receiver or the owner.
- **AC-20**: When a person leaves or is removed, their expenses, shares and settlements stay (spec 0002); nothing is deleted or rewritten. Deleting a trip deletes its expenses and settlements.
- **AC-21**: The trip currency is locked once the trip has a budget, an expense or a settlement, as well as the existing locks (item cost, booking price). Trying to change it answers "The currency is locked once a cost is entered" (`409`).

*Offline and sync*
- **AC-22**: Logging, editing and deleting an expense, recording and deleting a settlement and Undo all work offline: they show on screen at once, survive a restart, and go through the existing waiting changes queue (spec 0011) in the order made within each trip. Ids are made on the phone, so a retried create makes no duplicates. A change to a record someone else deleted is dropped with the toast from spec 0011 AC-10.
- **AC-23**: The budget, expenses and settlements are part of what the phone saves for each trip and part of every sync, so the page and its balances open with no signal. Every money write, and every budget change, raises the trip's revision (spec 0011 AC-13).
- **AC-24**: Two people changing different fields of one expense both keep their change; the same field keeps the later one. Balances always come from the data held on the phone, so two phones with the same data show the same suggestions.

*Access and layout*
- **AC-25**: Tabs, rows and buttons have touch targets of at least 44px and work by keyboard. Amounts are announced with the currency. Colour never carries meaning alone (AC-9). The page is usable at 360px wide with no sideways scrolling.

## Options considered

### Option 1: A Budget page under More with three tabs, balances worked out on the phone (chosen)

Budget, expenses and settlements live on one page under a row in More. Balances and suggested payments are pure functions in `shared/`, run on the phone from the synced records, and are never stored. Expenses and settlements use the same offline queue as every other record.

**Pros**:
- Works fully offline and needs no new infrastructure.
- No stored derived value that could go stale when an expense changes.
- No change to the full trip bar.

**Cons**:
- One more tap than a pill, and Budget is easy to overlook inside More.
- The balance rules must be identical on phone and in tests, so they need careful unit tests.

### Option 2: A seventh pill in the trip bar

**Pros**:
- One tap, very visible.

**Cons**:
- Six pills already strain a 360px phone (never measured); a seventh would force dropping labels or merging pills, which touches two shipped tabs.

### Option 3: Store balances and suggested payments on the server

The server keeps a balance row per person and a settle up list, updated on every write.

**Pros**:
- Reading is a single lookup.

**Cons**:
- A stored derived value goes stale the moment an edit, a delete or an offline replay lands in the wrong order, and balances are the one number people will check by hand.
- Offline would show a stale or empty settle up tab.

## Decision

**Chosen option**: Option 1: A Budget page under More with three tabs, balances worked out on the phone.

Add trip scoped `expenses` and `settlements` collections (spec 0002 shapes), the trip `budget` on the trip view, a REST surface under `/api/trips/:id`, a combined `money` payload in the per trip sync, and pure balance rules in `shared/`.

### Decisions made in this spec (pick, why, runner up)

- **Planned means the typed budget only.** Why: you chose it; item estimates and booking prices overlap with expenses and double count. Runner up: also show a "booked so far" line.
- **Budget shape is optional and loose.** An optional total and optional category amounts that need not add up. Why: spec 0002 shape, and nothing is forced. Runner up: derive the total from categories.
- **Split modes are equal and exact only.** Why: the stored `splitMode` values in spec 0002; percentages add a third mode for little gain. Runner up: add percentages.
- **Equal remainder goes to the earliest listed people, one cent each.** Why: spec 0002. The list order is the trip's member order, sent by the phone, so phone and server agree.
- **Balances are derived on read, never stored.** Formula: paid, minus shares, plus payments made, minus payments received. Why: nothing to go stale. Runner up: stored balances.
- **Fewest payments by greedy matching.** Largest debtor pays largest creditor, the larger side carries the rest, ties by user id. Why: simple, deterministic, and at most (people minus 1) payments. It is not always the absolute minimum for large groups, which is accepted. Runner up: exact minimum search, which is slow and unnecessary for 20 people.
- **A recorded settlement is an ordinary money record that moves balances.** Why: it keeps "Mark paid" and "undo" simple. Over or under paying just changes the next suggestions.
- **Rights.** Anyone on the trip adds expenses. Edit or delete only the person who logged it (`createdBy`) or the trip owner. Settlements are recorded by the payer, the receiver or the owner, and deleted by those or whoever recorded it. Budget set by the owner only. Why: money is disputable. Runner up: anyone edits anything, as in Packing.
- **Person rules when saving.** A new payer or sharer must be a current member; a former member already on the expense may stay. Why: avoids adding a person who cannot see the trip, without making old expenses uneditable.
- **Expense day is any valid day**, not limited to trip dates. Why: deposits and bookings are paid before the trip. Default is today when inside the trip, else the trip start day.
- **Blank title saves as the category label.** Why: the sheet needs only an amount.
- **Limits are 1000 expenses and 500 settlements per trip.** Why: far above a trip of 20 people, and small enough to sync without paging. Runner up: no limit.
- **One `money` payload**, not three queries. `GET /money` returns the expenses, settlements and the saved names of people who left. Why: the three change together, balances need all of them, and trip views do not carry former members. Runner up: separate lists with a names lookup each.
- **Budget is online only**, like other trip settings. Why: it is one owner's occasional edit and offline queueing it adds conflict rules for no gain. Expenses and payments, the daily actions, work offline.
- **Display formatting** uses the browser's `Intl.NumberFormat` with the trip currency. Why: no new dependency, correct symbols and grouping. The stored value stays the canonical string.
- **No notification when you are named in a split or a payment.** Why: reminders and notifications are not part of this feature. Runner up: a bell entry, a separate feature.
- **Build approach.** The project default is not written down; this plan uses the Skateboard slicing of 0013 (a usable list first, then richer).

## Rationale

The scope row asks for a budget, quick split entry and a correct who owes whom list. The deciding force is correctness: money is disputable, so the rules about rounding, who may change a record and how balances are computed have to be fixed in a spec and tested, not left to the build. Spec 0002 already settled the hard part (exact decimal money, shares stored per person, one locked currency), which is why this spec can stay small.

Deriving balances on read is the central choice. A stored balance would have to be updated by every create, edit, delete, offline replay and leaver case, and any missed path produces a number that quietly disagrees with the expenses behind it. A pure function over the synced records cannot disagree with its inputs, works offline for free, and can be tested with a table of cases. The cost is a few milliseconds of arithmetic on at most 1500 small records.

Putting Budget under More keeps the pill bar as it is. The bar is already as full as a 360px phone allows, and the Budget page is used in bursts (log an expense, check settle up at the end), not as a daily list like To do. Restricting edits to the logger and the owner is the one deliberate departure from Packing: the group editing a shared packing list is harmless, but one stray tap changing what a person owes is not.

## Feature design

**Data model sketch**: three pieces. The shapes of `expenses` and `settlements` are fixed in spec 0002; this spec writes them out and adds `createdBy` based rights. No Release 1 field changes.

`trips.budget` (already on the trip schema, optional): `{ total?: money, byCategory: Partial<Record<SpendCategory, money>> }`. It is added to `TripView` (as `budget`) so every member and the phone's saved trip carry it.

`expenses` (new, trip scoped, `group`, never public):

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id` | uuid (client UUIDv7) | yes | made on the phone |
| `tripId` | uuid → trips | yes | cascade on trip delete |
| `title` | string ≤120 | yes | trimmed; blank input is replaced by the category label before saving |
| `amount` | money > 0 | yes | canonical `x.yy`, at most 9 digits before the point |
| `category` | `SpendCategory` | yes | stay, travel, food, activities, shopping, other |
| `paidBy` | user id | yes | a current member when set or changed |
| `day` | `YYYY-MM-DD` | yes | any valid day |
| `notes` | string ≤1000 | yes (may be empty) | |
| `splitMode` | `'equal' \| 'exact'` | yes | |
| `shares` | `{ userId, amount: money }[]` | yes | 1 to 20 entries, unique `userId`; amounts sum to `amount` exactly; equal shares differ by at most 0.01 |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | `createdBy` decides who may edit (with the owner) |

`settlements` (new, trip scoped, `group`, never public):

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id`, `tripId` | as above | yes | |
| `fromUserId` | user id | yes | the payer; current or former member |
| `toUserId` | user id | yes | the receiver, not equal to `fromUserId`; current or former member |
| `amount` | money > 0 | yes | |
| `settledAt` | ISO moment | yes | set by the server |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | |

Zod schemas and privacy maps live in `shared/schema/expense.ts` and `shared/schema/settlement.ts`, with request and view types in `shared/schema/money-api.ts`. Both collections are registered in `COLLECTIONS` as trip scoped and not personal, so trip delete walks them. Indexes `{ tripId: 1, day: 1 }` for expenses and `{ tripId: 1 }` for settlements (spec 0002). Limits `LIMITS.expenses = 1000`, `LIMITS.settlements = 500`. No migration and no backfill.

**State transitions**: none. Records are created, changed and deleted; there is no status.

**Balance and suggestion rules** (`shared/balances.ts`, pure, uses `big.js` through `shared/money.ts`):
- `balances(expenses, settlements)`: for each user, `net = Σ amount where paidBy = u − Σ share where userId = u + Σ settlement.amount where fromUserId = u − Σ settlement.amount where toUserId = u`. A positive net is owed money; a negative net is a debt. Nets sum to exactly 0.00. People with exactly 0.00 are omitted from suggestions.
- `suggestedPayments(balances)`: sort debtors by owed amount descending then user id, creditors by amount descending then user id; repeatedly pay `min(debt, credit)` from the first debtor to the first creditor and carry the remainder. Output `{ from, to, amount }[]`, at most (people minus 1) entries.
- `splitEqual` (already in `shared/money.ts`, spec 0002) produces equal shares.

**API surface** (all under `/api/trips/:id`; every route checks membership first and reaches records only through `tripScope`; amounts are money strings):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/money` | GET | none | `{ expenses: ExpenseView[], settlements: SettlementView[], formerMembers: { userId, name }[] }` | member | 403, 404 |
| `/expenses` | POST | `id` uuid (req), `amount` (req), `category` (req), `title` (opt), `day` (req), `notes` (opt), `paidBy` (req), `split` (req): `{ mode: 'equal', userIds: string[] }` or `{ mode: 'exact', shares: { userId, amount }[] }` | `ExpenseView`, `201`; `200` when the id already exists in this trip | member | 400 validation, bad person or sum mismatch, 409 at 1000 or id taken elsewhere |
| `/expenses/:expenseId` | PATCH | any of `amount`, `category`, `title`, `day`, `notes`, `paidBy`, `split` | `ExpenseView` | member who logged it, or owner | 400, 403 not yours, 404 gone |
| `/expenses/:expenseId` | DELETE | none | `204` | member who logged it, or owner | 403, 404 |
| `/settlements` | POST | `id` uuid (req), `fromUserId` (req), `toUserId` (req), `amount` (req) | `SettlementView`, `201`; `200` when the id exists in this trip | payer, receiver or owner | 400 same person or not a member, 403, 409 at 500 |
| `/settlements/:settlementId` | DELETE | none | `204` | payer, receiver, recorder or owner | 403, 404 |
| `/budget` | PUT | `total` (money or null), `byCategory` (partial record of money; a missing key clears it) | `{ budget }` | owner | 400, 403 not owner |

`ExpenseView` is the expense with `_id` as `id` and without `tripId`. `SettlementView` likewise. The whole `money` payload also joins the sync payload as `SyncedTrip.money` (spec 0011). `GET /money` needs no paging: at most 1000 and 500 small records. Request schemas live in `shared/schema/money-api.ts` (`createExpenseInput`, `patchExpenseInput`, `createSettlementInput`, `budgetInput`) and are checked on the phone before sending.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Expenses list | records | `GET /money`, or the synced copy, in query `['money', tripId]` |
| Expenses list | day grouping and order | derived: `day` descending, then `createdAt` descending |
| Expenses list | "Total spent" | derived: sum of `amount` over all expenses |
| Row | payer and sharer names | `paidBy` and `shares[].userId` looked up in the trip view `members`, then `money.formerMembers` |
| Row | "split N ways" | derived: `shares.length` and `splitMode` |
| Log expense | id | client UUIDv7 made when the sheet opens; reused by Undo |
| Log expense | `amount` | the Amount field, normalised by the shared `money` schema |
| Log expense | `category` | the Category field, default `food` |
| Log expense | `title` | the Title field; if blank, the category label (chosen here) |
| Log expense | `day` | the Day field; default derived from today in India time (`shared/time.ts`) and the trip start and end days |
| Log expense | `paidBy` | the "Paid by" choice, default the session user |
| Log expense | `split` | the "Split" choice; default `equal` among all current members from the trip view `members` |
| Log expense | `shares` | server and phone: `splitEqual(amount, userIds)` for equal; the entered amounts for exact |
| Log expense | member order for the remainder | the order of `userIds` in the request; the phone sends trip view `members` order |
| Log expense | `createdBy`, `updatedBy` | server: the session user |
| Edit, delete rights | who may | server and phone: `createdBy === session user` or the caller's role on the trip is `owner` |
| Log expense | the 1000 limit | server: count of the trip's expenses |
| Budget tab | spent per category and total | derived: sum of `amount` by `category`, and overall |
| Budget tab | budget, left, over by | `trips.budget` from the trip view; left or over derived as budget minus spent |
| Set budget | who may | server: the caller's role on the trip is `owner` |
| Settle up | balances | derived by `balances()` from expenses and settlements |
| Settle up | suggested payments | derived by `suggestedPayments()` |
| Settle up | "You are owed or owe" | the session user's entry in `balances()` |
| Mark paid | `fromUserId`, `toUserId`, default amount | the chosen suggestion |
| Mark paid | `settledAt` | server: now |
| Mark paid | who may | server and phone: the caller is `fromUserId`, `toUserId` or the trip owner |
| Money display | currency symbol and grouping | `trip.currency` with the browser's `Intl.NumberFormat` |
| Offline | change labels | "Log expense 'Dinner'", "Edit 'Dinner'", "Delete 'Dinner'", "Record payment of ₹500" in the "Didn't sync" list |

**Key invariants**:
- `sum(expense.shares.amount) = expense.amount` exactly, with `big.js`; every sharer is unique; equal shares differ by at most 0.01.
- A settlement's `fromUserId` differs from `toUserId`.
- All money values are canonical `x.yy` strings; no ordinary number arithmetic on money.
- Balances are never stored; the sum of all nets is exactly 0.00.
- Only the logger or the trip owner changes or deletes an expense; only the owner sets the budget.
- `trip.currency` cannot change once a budget, expense or settlement exists.
- No money field is ever in a public projection, the invite preview or a notification.

**Security model**: group level data (spec 0002), never public. Every member can read all budget, expense and settlement records of their trip. Writes check membership, then the rights above, and reach records only through `tripScope`. The `createdBy` and caller role are read from the session and the trip on the server, never from the request. No payment processor is involved and no card or bank data is stored; the amounts are a ledger between friends. No compliance scope applies. Log only ids, never titles, notes or amounts.

**Configuration required**: none.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: log "Dinner" 100.00 paid by you, split equally among three; the shares are 33.34, 33.33, 33.33 and Total spent is 100.00. Verifies **AC-2**, **AC-3**, **AC-5**
- Rounding table: 0.01 among 3, 100.00 among 7, 10.00 among 1, and an exact split of 99.99 that adds up. Verifies **AC-5**, **AC-6**
- Exact refusal: shares that sum to 99.99 on a 100.00 expense are refused. Verifies **AC-4**
- Balances: a fixed set of expenses and settlements gives nets that sum to 0.00 and the expected suggested payments; recording a suggested payment empties it. Verifies **AC-12**, **AC-13**, **AC-14**
- Former member: a person who left with a balance still appears, the owner records their payment, and their old expense keeps their name. Verifies **AC-16**, **AC-19**, **AC-20**
- Rights: the logger and the owner can edit; another member gets `403`; a stranger gets `403`; an expense id from another trip gets `404`. Verifies **AC-7**, **AC-18**
- Budget: only the owner can set it; clearing a category with a missing key works; nothing offline. Verifies **AC-9**, **AC-10**
- Planned means typed: adding an item estimate or booking price changes no number on the Budget tab. Verifies **AC-11**
- Limits: the 1001st expense and the 501st settlement answer `409`. Verifies **AC-17**
- Currency lock: changing the trip currency after an expense, a settlement or a budget answers `409`. Verifies **AC-21**
- Idempotent create and Undo: the same id twice makes one record; Undo recreates the same id. Verifies **AC-8**, **AC-22**
- Offline: log, edit and delete with no signal, restart, reconnect; changes arrive once and in order; an edit to an expense a companion deleted is dropped with the toast. Verifies **AC-22**, **AC-23**, **AC-24**
- Clash: A edits the title, B edits the category of one expense; both survive. Verifies **AC-24**
- Trip delete: no expenses or settlements remain. Verifies **AC-20**
- Layout: the page fits 360px with no sideways scroll. Verifies **AC-25**

## Build plan

Skateboard (assumed, as in 0013): the first slice is an expense list you can already use end to end, then it gets richer.

1. [x] Shared rules and records: `shared/balances.ts` (`balances`, `suggestedPayments`), `shared/schema/expense.ts`, `shared/schema/settlement.ts`, `shared/schema/money-api.ts` (requests, views, `MoneyView`), `LIMITS.expenses` and `LIMITS.settlements`, register both collections in `COLLECTIONS`, collection handles and indexes, and add `budget` to `TripView`. Unit tests for the balance and rounding tables. Satisfies **AC-5**, **AC-6**, **AC-12**, **AC-13**, **AC-17**
2. [x] Server: `server/domain/money.ts` (pure create and patch rules: shares, person checks, rights), `server/money/money.ts` (list, idempotent create with limits, patch, delete, settlements, budget) and `server/routes/money.ts` mounted under `/trips/:id`; extend `tripHasCosts` to count budget, expenses and settlements; every write raises the revision. Satisfies **AC-4**, **AC-7**, **AC-10**, **AC-14**, **AC-15**, **AC-17**, **AC-18**, **AC-19**, **AC-21**, **AC-24**
3. [x] Sync and cleanup: add `money` to `SyncedTrip` and `fullTrip`; confirm trip delete walks the new collections; leaving or removal changes nothing. Satisfies **AC-20**, **AC-23**
4. [x] App data: `src/lib/money.ts` (query `['money', tripId]`, mutations through the offline queue, Undo, display formatting), optimistic builders in `src/lib/optimistic.ts`, register the query in `src/lib/offline-cache.ts` and the sync writes in `src/lib/sync.ts`. Satisfies **AC-22**, **AC-23**
5. [x] First usable page: the "Budget" row in More, route `/trips/$tripId/budget` with the three tab shell, the Expenses tab (total, day grouped list, empty, loading and error states) and the "Log expense" sheet with the equal split default. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-25**
6. [x] Split and editing: "Change split" (payer, sharers, exact amounts with the unassigned counter), the expense sheet read only or editable by rights, delete with Undo. Satisfies **AC-4**, **AC-7**, **AC-8**
7. [x] Budget tab and "Set budget" sheet for the owner. Satisfies **AC-9**, **AC-10**, **AC-11**
8. [x] Settle up tab: your balance line, suggested payments, "Mark paid" sheet, payments recorded with delete and Undo, former members. Satisfies **AC-12**, **AC-13**, **AC-14**, **AC-15**, **AC-16**
9. [x] Tests and route checks: `scripts/check-money.ts` (create and idempotency, shares and rounding, rights matrix, budget owner only, limits, currency lock, balances through the API, leaver, trip delete) and unit tests for balances, rounding, and the offline replay of money changes. Satisfies **AC-5** to **AC-8**, **AC-10**, **AC-17** to **AC-24**

## Consequences

**Positive**:
- A group can log, split and settle expenses with exact arithmetic and a clear record of who owes whom, offline included.
- No new infrastructure and no stored derived numbers, so balances cannot drift from the expenses.
- Rights are stricter than Packing where money is concerned, so a stray tap cannot change what someone owes.

**Negative / tradeoffs**:
- Budget sits one tap deeper than the pill tabs and is easy to miss.
- Only one currency per trip, and only two decimal currencies, as spec 0002 already accepted; a trip abroad that spends in two currencies cannot record both.
- Suggested payments by greedy matching are not always the absolute minimum number for a large group.
- Trip Album records payments but never moves money, so "settled" is only as honest as the people marking it; either side can mark a payment, so a wrong or false record is possible and is fixed by deleting it.
- A person who leaves with a balance keeps a debt that only the owner can record a payment for.
- Every money write raises the trip revision, so companions re download the trip once for each change.

**Neutral**:
- `TripView` and the sync payload grow by the budget and up to 1500 small records per trip.
- Spec 0002 needs a small note that expenses were built with `createdBy` rights and that `GET /money` carries former member names.

## Follow-up

- [ ] Update scope row #15 after you confirm this spec (done by this skill): description unchanged except Budget lives in More; add the build milestones.
- [ ] Check the Budget page at 360px wide while building slice 5 (AC-25), and the More row placement.
- [ ] When a person leaves with an unsettled balance, the leave dialog does not warn them; consider a warning later as a small enhancement to the leave flow.
- [ ] Multiple currencies per trip (a trip abroad) are deferred by spec 0002; revisit as a separate feature if needed.
- [ ] `/sync` after the build: record in spec 0002 the `createdBy` rights and the `GET /money` shape.
