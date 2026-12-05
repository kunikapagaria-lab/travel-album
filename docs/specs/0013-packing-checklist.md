# 0013. Packing checklist

**Date**: 2026-12-02
**Status**: Accepted

## Summary

Each trip gets a Packing tab with two lists: a Shared list the whole group edits, and a Mine list only you can see. You add things quickly (type and press Enter, or paste a list), tick them off as you pack, and give shared items to a companion ("Ravi brings the speaker"). Everything works offline and syncs later, the same way the itinerary does. There are no templates: the scope row first asked for them, and you chose to leave them out.

## Context

Packing is the last job before a trip, and it happens in a hurry, often at night, often with a weak signal. A group also needs two different kinds of list: things the group shares (a speaker, a first aid kit, one big power strip) where it matters who brings what, and things that are only yours (your own clothes and charger) that nobody else should see.

Spec 0002 already fixed the record for this: a `packingItems` collection tied to a trip, where an empty `ownerId` means the group list and a set `ownerId` means a private item, with text, an optional section, an optional assignee, a packed flag and who packed it. It also reserved a `packingTemplates` collection and three empty built in template names in `shared/templates.ts`. Spec 0002 also promised that when someone leaves, their private packing items go and they are cleared as assignee.

What is undecided is everything a person touches: where the list lives in a trip whose pill bar already holds Today, Plan, Tickets and More, how the two lists show, how items are grouped, how fast adding feels, how a tick behaves for a group, and how it all behaves offline. The app is a mobile first PWA (a web app you install on your phone), one person builds it, and the workflow level is Prototype, so reusing patterns from spec 0006 (items), 0009 (contacts) and 0011 (offline queue and sync) beats inventing new ones.

## Requirements

**User stories**:
- As a traveller, I want one shared list for things the group brings together, so nobody forgets the speaker or buys two.
- As a traveller, I want a private list of my own things, so my packing stays my business.
- As a planner, I want to give a shared item to a companion, so we all know who brings what.
- As a traveller packing in a hurry, I want to add many items fast and tick them off with one tap, so the list helps instead of slowing me down.
- As a traveller with patchy signal, I want to add and tick items offline and trust they sync later.

**Acceptance criteria**:

*The screen*
- **AC-1**: The trip bar gets a fifth item, "Packing", between Tickets and More, opening `/trips/$tripId/packing`. It is there in every trip stage (planning, live, completed). The page has two tabs, "Shared" (the default) and "Mine". Each tab shows the line "X of Y packed" for that whole list (not affected by the filter in AC-5).
- **AC-2**: A tab lists its unpacked items under section headings. Sections appear in the order of their first item (the lowest `sortKey` in the section); items with no section sit under "Other", always last. Inside a section, items follow `sortKey` and a new item goes to the end. No heading is shown when the whole list has no sections. Each row has a checkbox, the text, and on the Shared tab a small avatar of the assignee when there is one. Tapping the text opens the item sheet (AC-9); tapping the checkbox packs the item.
- **AC-3**: Packing an item moves it at once into a "Packed (N)" section at the bottom, collapsed each time you open the page (the header toggles it and carries `aria-expanded`). Packed items are struck through and still show their section as a small label. On the Shared tab a packed row also says "Packed by <name>" (the person who ticked; a former member shows their saved name). Unticking an item returns it to its section. The section is hidden when nothing is packed.
- **AC-4**: The Mine tab carries a short note with a lock icon, "Only you can see this list". The Shared tab says "Everyone on the trip can see and edit this list". With an empty list each tab shows its own empty state and the add box (Shared: "Nothing on the shared list yet", "Things the group brings together, like a speaker or a first aid kit"; Mine: "Your own list", "Only you can see it"). Loading shows skeleton rows. A failed load shows the error state with Retry.
- **AC-5**: The Shared tab has an "Assigned to me" chip, off by default and not remembered. While on, both the unpacked sections and the Packed section show only items assigned to you; if there are none the page says "Nothing is assigned to you".

*Adding*
- **AC-6**: Each tab has an add box at the top: a text field and a section picker. Pressing Enter adds the item and keeps the box open and focused. The item appears at once, at the end of the chosen section. The picker offers "No section", every section already used on that list, and a typed new name (up to 40 characters; a name that matches an existing section ignoring case and surrounding spaces reuses that section's spelling). The picker remembers your last choice for each tab until the page is reloaded; the first choice is "No section". Empty or space only text adds nothing.
- **AC-7**: Item text is trimmed, required, and at most 200 characters. A longer text is refused with "Keep it to 200 characters" under the field.
- **AC-8**: "Paste a list" in each tab's menu opens a sheet with a multi line box, the section picker from AC-6, and a count that updates as you type ("12 items"). Each non empty line becomes one item; a leading bullet or checkbox mark (`-`, `*`, `•`, `[ ]`, `[x]`) is stripped and the line is trimmed. One paste adds at most 100 items. If a line is over 200 characters, or the paste is over 100 lines, or it would pass the list limit in AC-13, nothing is added and the sheet says what to fix (for example "You can add 12 more items to this list; your paste has 40"). Otherwise all the items are added at once to the chosen section, in the order pasted.

*Editing, assigning, deleting*
- **AC-9**: The item sheet (a dialog from 768px) has: Text (required, up to 200), Section (the picker from AC-6), "Assigned to" (Shared tab only: None or any current member), and "Delete item". Saving sends only the fields you changed.
- **AC-10**: Any current member may assign a shared item to any current member, reassign it, or clear it. The Mine tab has no assignee. Assigning a person who has left the trip is refused. When a person leaves or is removed, they are cleared as assignee on every shared item (AC-15).
- **AC-11**: "Delete item" deletes at once and shows a toast "Item deleted" with "Undo" for about 6 seconds. Undo creates the item again with the same id and fields, including its packed state. Deleting an item that is already gone just refreshes the list.
- **AC-12**: Each tab's menu has "Untick all", on only when something is packed. It asks "Untick N items on the shared list?" (or "…on your list?") and on confirm sets every packed item of that list to not packed. The shared list change is for the whole group.

*Rules and limits*
- **AC-13**: Each list holds at most 300 items: the shared list per trip, and your own list per person per trip. Going over answers "The shared list already has 300 items" (`409`) or "Your list already has 300 items".
- **AC-14**: Every current member can read, add, edit, tick and delete every shared item. A personal item can be read or changed only by its owner: every other person, including the trip owner, gets `404` for it, and it never appears in another person's list, sync or any other response. A non member gets `403`, a missing trip `404`, an item id from another trip `404`. Packing is never part of the shared itinerary, never in the invite preview, and creates no reminders or notifications.
- **AC-15**: When a person leaves or is removed, their personal items for that trip are deleted, and they are cleared as assignee on shared items. Shared items they added or ticked stay; "Packed by" keeps showing their name from the former members record.
- **AC-16**: Deleting a trip deletes all its packing items, shared and personal.

*Offline and sync*
- **AC-17**: Every packing action (add, paste, tick, edit, assign, delete, Undo, Untick all) works offline: it shows on screen at once, survives a restart, and goes through the existing waiting changes queue (spec 0011), in the order made within each trip. Item ids are made on the phone, so a retried create or paste makes no duplicates. An edit or tick on an item someone else deleted is dropped with the toast from spec 0011 AC-10 ("<text> was deleted by someone else, your change wasn't saved").
- **AC-18**: Packing items are part of what the phone saves for each trip and part of every sync: your shared items and your own items arrive with the trip, and the page opens with no signal. Every packing write, shared or personal, raises the trip's revision (spec 0011 AC-13).
- **AC-19**: Two people changing different fields of one item both keep their change; the same field keeps the later one. Two people ticking the same item leave it packed, with the later person's name.

*Access*
- **AC-20**: Checkboxes and rows have touch targets of at least 44px, are reachable and usable by keyboard, and carry a label like "Packed: Charger"; a packed item is shown by a check and a strike through, never by colour alone.

## Options considered

### Option 1: A Packing tab with Shared and Mine sub tabs (chosen)

A fifth pill in the trip bar opens a page with two tabs, one list visible at a time, built on the existing `packingItems` shape from spec 0002, plain sections, a quick add box and a paste sheet.

**Pros**:
- One tap from the trip, which matters because this list is opened often before and during the trip.
- One list at a time keeps a phone screen short and makes it obvious which list a new item goes into.
- Reuses the data shape from spec 0002, the offline queue from 0011 and the sheet and row patterns from 0006 and 0009.

**Cons**:
- The trip bar grows to five items. Only the active one shows its label, so it should still fit a 360px phone, but spec 0009 flagged the risk and it must be checked.
- You cannot see shared and personal items together in one glance.

### Option 2: A section inside the Plan or Tickets tab

Packing sits under bookings in Tickets, as contacts do.

**Pros**:
- No new pill, no bar growth.

**Cons**:
- Tickets already holds bookings and contacts; a long packing list would bury both.
- A packing list is a task you work through, not reference material, so it does not fit a tab about tickets.

### Option 3: One merged list with a "Mine" badge

Shared and personal items in a single list, personal ones marked.

**Pros**:
- Fewest taps to scan everything.

**Cons**:
- Easy to add an item to the wrong list by accident, and an accidental shared add of something private is a real privacy slip.
- "Mine" privacy cannot be told from a glance at a mixed list.

## Decision

**Chosen option**: Option 1: A Packing tab with Shared and Mine sub tabs.

Add a trip scoped, personal `packingItems` collection (spec 0002 shape), a REST surface under `/api/trips/:id/packing`, the items inside the existing per trip sync, and a Packing page with a quick add box, a paste sheet and an item sheet. No templates.

### Decisions made in this spec (pick, why, runner up)

- **No templates, built in or saved.** You asked to drop them. The `packingTemplates` collection from spec 0002 is not created, and the stub `shared/templates.ts` is deleted in the build. Why: scope. Runner up: keep only the three built in ones.
- **One tick for the group on the shared list**, stored as `packed` plus `packedBy`. Why: matches the spec 0002 shape; each person ticking their own copy would need a new per person table. Runner up: per person ticks.
- **Ticking is a field edit with last write wins** (spec 0011 AC-9). Packing sets `packedBy` to the person who ticked; unpacking clears it. Why: the same rule as every other record, no special case.
- **Packed items go to a collapsed section at the bottom**, not struck through in place. Why: your choice; the remaining list is what you still have to do. Runner up: strike through in place.
- **Sections are free text on the item**, with no section table. Section order comes from the first item, "Other" is last. Why: sections cost nothing to create and need no rename or delete screens. Runner up: a fixed list of sections.
- **No drag to reorder.** Items keep a `sortKey` (spec 0002) and a new item goes last in its section. Why: the order inside a section rarely matters, and drag adds offline ordering clashes. Runner up: reuse the itinerary drag.
- **Move to another list is not offered.** A shared item cannot become personal or back, because `ownerId` never changes after create. Why: avoids a privacy path where an item changes who can see it. Runner up: a "Move to Mine" action.
- **Paste is one request, not many.** `POST /packing/bulk` creates up to 100 items together, all or nothing. Why: one queued change instead of 100, and a clean limit check. Runner up: 100 single creates.
- **Untick all is one request**, not one per item. Why: one queued change, and it cannot half finish.
- **The "Assigned to me" chip is a screen setting**, not saved. Why: it is a quick look, not a preference.
- **Every packing write raises the trip revision**, including personal ones. Why: simplest and correct, since your other phone needs the change. A companion's next sync downloads the trip again and finds nothing new for them; the cost is a few kilobytes. Runner up: no raise for personal writes, which would leave your other phone stale.
- **The page stays fully editable in every trip stage.** Why: same as the itinerary and tickets; no extra rules to test.
- **Names shown** ("Packed by", assignee avatar) come from the trip view's `members`, or from `formerMembers` for people who left.

## Rationale

A group has two kinds of packing, and the scope row already says so: a shared list and a personal list for each person. The deciding force is privacy plus speed on a phone. The personal list must be private by construction, not by convention, which is why `ownerId` is set only by the server from the signed in person and every read goes through `tripScope` (the existing scoped access helper), whose personal collection rule already returns shared items plus your own and nothing else. Two tabs make the difference visible to the person using it, and a small lock note says so out loud.

Reusing what exists keeps this small. Spec 0002 already fixed the record and the indexes; spec 0011 already gives offline writes, replay, and the revision based sync; spec 0009 showed how a trip scoped list with a sheet and Undo looks. The only truly new pieces are the packed section, the paste sheet and the two bulk requests. Dropping templates removes the one piece that needed a second collection and an editor, which fits a Prototype tier project: you can bring templates back later as their own feature.

You asked for the Packed section to collapse at the bottom rather than strike through in place. That is a sound call here because the question you ask while packing is "what is left", and a list that shrinks as you tick answers it. The cost is that a tick moves the row; it is handled by showing the move at once and keeping the count line ("X of Y packed") on screen.

## Feature design

**Data model sketch**: a new `packingItems` collection, shape fixed in spec 0002, now written out in full. No change to any Release 1 field.

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id` | uuid (client UUIDv7) | yes | made on the phone |
| `tripId` | uuid → trips | yes | |
| `ownerId` | user id or null | yes (may be null) | null = shared list. Set = the owner's private item. Set by the server from the session, never read from the client. Never changes after create. |
| `text` | string ≤200 | yes | trimmed, not empty |
| `section` | string ≤40 or null | yes (may be null) | trimmed |
| `assigneeId` | user id or null | yes (may be null) | null on personal items. On shared items a current member. |
| `packed` | boolean | yes | |
| `packedBy` | user id or null | yes (may be null) | set to the person who ticked when `packed` is true; null when false. On personal items it is the owner. |
| `sortKey` | string | yes | fractional index (`shared/order.ts`); a new item goes after the last item of the same list |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | |

Privacy map: shared items are `group`; personal items are `private` (rule from spec 0002); nothing is `public`. Zod schema `packingItemDoc` and privacy map live in `shared/schema/packing.ts`; the collection is registered in `COLLECTIONS` as trip scoped and personal, so trip delete walks it.

Index `{ tripId: 1, ownerId: 1 }` (spec 0002), added to `server/indexes.ts`. Limit `LIMITS.packingItems = 300` per list. No migration, no backfill.

**State transitions**: an item is `packed: false` or `true`. Either person may flip it any time; there is no other state.

**API surface** (all under `/api/trips/:id`, every route checks membership first and reaches records only through `tripScope`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/packing` | GET | none | `PackingItemView[]` (shared items plus your own) | member | 403, 404 |
| `/packing` | POST | `id` uuid (req), `list` `'shared' \| 'mine'` (req), `text` (req), `section` (opt, null), `assigneeId` (opt, shared only) | `PackingItemView`, `201`; `200` when the id already exists in this trip and list | member | 400 validation or bad assignee, 409 at 300 items or id taken elsewhere |
| `/packing/bulk` | POST | `list` (req), `section` (opt), `items: { id: uuid, text }[]` (req, 1 to 100) | `PackingItemView[]`, `201`; ids that already exist are returned as they are | member | 400 validation, 409 over the limit (nothing added) |
| `/packing/:itemId` | PATCH | any of `text`, `section` (null clears), `assigneeId` (null clears), `packed` | `PackingItemView` | member | 400 bad assignee, 404 gone or not yours |
| `/packing/:itemId` | DELETE | none | `204` | member | 404 gone or not yours |
| `/packing/untick` | POST | `list` (req) | `{ changed: number }` | member | 403, 404 |

`PackingItemView` is the item with `_id` as `id`, `list` (`'shared'` when `ownerId` is null, else `'mine'`) instead of `ownerId`, and without `tripId`. Request schemas live in `shared/schema/packing-api.ts` (`createPackingInput`, `bulkPackingInput`, `patchPackingInput`, `untickPackingInput`). `GET /packing` needs no paging: at most 300 shared plus 300 yours, small rows. `PackingItemView[]` also joins the sync payload as `SyncedTrip.packing` (spec 0011).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List | items for the page | `GET /packing`, or the synced copy, in query `['packing', tripId]` |
| List | which tab an item is on | `view.list` |
| List | section order | derived: sections by their lowest `sortKey`; "Other" (no section) last |
| List | order inside a section | `sortKey` ascending |
| Count line | "X of Y packed" | derived from the tab's list: `packed` count over total, ignoring the filter |
| Row | assignee avatar and name | `assigneeId` looked up in the trip view's `members` (then `formerMembers`) |
| Packed row | "Packed by <name>" | `packedBy` looked up the same way (Shared tab only) |
| "Assigned to me" | which items stay | `assigneeId === session user id` |
| Add | id | client UUIDv7 when the item is made; reused by Undo |
| Add | `ownerId` | server: null for `list: 'shared'`, the session user id for `list: 'mine'` |
| Add | `sortKey` | server: `sortKeyBetween(lastKey, null)` where `lastKey` is the highest `sortKey` on the same list |
| Add | `section` | the section picker; reuses an existing section's spelling (case and spaces ignored, matched against the sections in the cached list on the client and in the stored list on the server) |
| Add | picker default | "No section" on first use; later the last choice for this tab in this page load |
| Add, bulk | the 300 limit | server count of the same list through `tripScope`: `ownerId: null` for shared, `ownerId: <user>` for mine |
| Paste | lines | the textarea split on line breaks; blank lines dropped; leading `-`, `*`, `•`, `[ ]`, `[x]` stripped; trimmed |
| Tick | `packedBy` | server: the session user id when `packed` is true, null when false |
| Assign | choices | the trip view's current `members` |
| Assign | validity | server: the id must be in `trip.members` (400 "That person is not on this trip") and the item must be on the shared list |
| Untick all | which items | server: `packed: true` items of that list (`ownerId` null or the session user) |
| Delete, Undo | the recreated item | the client holds the deleted item's values for 6 seconds |
| Offline | change labels | "Add 'Charger'", "Pack 'Charger'", "Edit 'Charger'", "Delete 'Charger'" in the "Didn't sync" list |

**Key invariants**:
- A personal item (`ownerId` set) is readable and writable only by that owner, and has `assigneeId` null.
- `ownerId` never changes after create, and the client never sends it.
- `packedBy` is set exactly when `packed` is true.
- At most 300 items per list (shared: per trip; personal: per owner per trip), checked on create and paste.
- A shared item's `assigneeId` is null or a current member.
- No packing field is ever in a public projection, the invite preview, or a notification.

**Security model**: group level data for the shared list, private data for personal items (spec 0002). Any current member may read and write every shared item. Every route checks membership, then reaches records only through `tripScope`, whose personal rule filters to `ownerId` in null or the caller and refuses writes with another person's `ownerId`; other people's personal ids therefore answer `404`. The trip owner has no extra reach into other people's personal items. No sensitive third party data is stored; item text is free text up to 200 characters, so log only ids, never text.

**Configuration required**: none.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: add "Passport" to the Shared tab under "Documents", tick it, see it move to Packed with "Packed by <you>", untick it, see it return. Verifies **AC-2**, **AC-3**, **AC-6**
- Privacy: A adds a personal item; B's `GET /packing`, B's sync, and B's `PATCH` and `DELETE` on its id all show nothing or answer `404`; the trip owner gets the same. Verifies **AC-14**, **AC-18**
- Assign and leave: assign a shared item to Ravi; Ravi leaves; the item stays and has no assignee, and Ravi's personal items are gone. Verifies **AC-10**, **AC-15**
- Paste: a 12 line paste with bullets makes 12 items in the chosen section; a paste of 301 total items, or a 201 character line, adds nothing and says why. Verifies **AC-8**, **AC-13**
- Limit: the 301st item on a list answers `409`; the limit is per list and per person. Verifies **AC-13**
- Idempotent create: the same `id` sent twice makes one item; Undo recreates the same id with its packed state. Verifies **AC-11**, **AC-17**
- Offline: add, tick and delete with no signal, restart, reconnect; the changes arrive once and in order; an edit on an item a companion deleted is dropped with the toast. Verifies **AC-17**, **AC-19**
- Clash: A edits the text, B edits the section of the same item; both survive. A and B both tick it; it stays packed. Verifies **AC-19**
- Untick all: confirms, then clears every packed item of that list only. Verifies **AC-12**
- Auth: a stranger gets `403` on every route; an item id from another trip gets `404`. Verifies **AC-14**
- Trip delete: no packing items remain for the trip. Verifies **AC-16**

## Build plan

Skateboard: the first slice is a list you can already use end to end, then it gets faster and richer.

1. [x] Data and server: `shared/schema/packing.ts` (document and privacy map) and `shared/schema/packing-api.ts` (requests and `PackingItemView`), register `packingItems` in `COLLECTIONS`, add `LIMITS.packingItems`, add the index in `server/indexes.ts`, and the server module `server/packing/packing.ts` (list, idempotent create with the 300 limit, patch with assignee and tick rules, delete) with routes in `server/routes/packing.ts` mounted under `/trips/:id`. Every write raises the revision. Satisfies **AC-7**, **AC-10**, **AC-13**, **AC-14**, **AC-19**
2. [x] Sync and cleanup: add `packing` to `SyncedTrip` and `fullTrip` in `server/sync/sync.ts`; in `removeMemberCleanup` delete the leaver's personal items and clear them as assignee on shared items (bump the revision when anything changed); confirm trip delete walks the new collection; delete `shared/templates.ts`. Satisfies **AC-15**, **AC-16**, **AC-18**
3. [x] App data: `src/lib/packing.ts` (query `['packing', tripId]`, create, patch, delete with Undo, grouping and ordering helpers, section matching), register the query in `src/lib/offline-cache.ts` and the sync writes and cleanup in `src/lib/sync.ts`, and register the mutations with the offline queue like items and contacts. Satisfies **AC-17**, **AC-18**
4. [x] First usable page: the "Packing" pill and route `/trips/$tripId/packing`, Shared and Mine tabs, the count line, section headings, rows with checkbox and text, the Packed section, the quick add box with the section picker, empty, loading and error states, the lock note. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-6**, **AC-20**
5. [x] Item sheet: edit text, section and assignee, delete with Undo, and the "Assigned to me" chip. Satisfies **AC-5**, **AC-9**, **AC-10**, **AC-11**
6. [x] Paste a list (`POST /packing/bulk` and the sheet) and Untick all (`POST /packing/untick` with its confirm). Satisfies **AC-8**, **AC-12**, **AC-13**
7. [x] Tests and route checks: `scripts/check-packing.ts` (create, idempotent create, bulk, limits, assignee rules, privacy matrix, leaver cleanup, trip delete) and unit tests for section ordering and matching, paste parsing, and the offline replay of packing changes. Satisfies **AC-8**, **AC-13**, **AC-14**, **AC-15**, **AC-16**, **AC-17**, **AC-19**

## Consequences

**Positive**:
- The group gets a clear shared list with owners for each item, and each person keeps a private list, with privacy enforced by the server and not by the screen.
- No new infrastructure and no new collection beyond the one spec 0002 designed; offline and sync come from what is already built.
- Dropping templates keeps the feature small and ships it sooner.

**Negative / tradeoffs**:
- No templates means a similar trip starts from an empty list every time; there is no copy from an earlier trip, and no move between the shared and personal list (delete and add again).
- The trip bar grows to five items. Spec 0009 warned about this; the layout must be checked on a 360px phone.
- A personal write raises the trip revision, so a companion's next sync downloads that trip once more for no visible change.
- Last write wins on a tick means two people ticking at the same moment show only the later person's name.

**Neutral**:
- The scope row for #13 and spec 0002 still mention templates; both need a small edit (see Follow-up).
- Sync payload size grows by up to 600 small rows per trip per person.

## Follow-up

- [ ] Update scope row #13: remove the template wording from the description and "Done when", and tick off the design task. The row is edited by this skill once, right after you confirm this spec.
- [ ] `/sync` after the build: note in spec 0002 that `packingTemplates` was never created and `shared/templates.ts` was removed; later templates, if wanted, are a new feature.
- [ ] Check the five item trip bar on a 360px phone while building slice 4, and shorten a label if it does not fit.
- [ ] Reminders for packing ("pack tonight") are not part of this feature; if wanted they belong with the to do list reminders (#14).
