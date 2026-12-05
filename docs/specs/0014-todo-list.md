# 0014. To do list

**Date**: 2026-12-02
**Status**: Accepted

## Summary

Each trip gets a To do tab with two lists: a Shared list the whole group edits, and a Mine list only you can see. You add tasks fast (type and press Enter, or paste a list), tick them off into a Done section, and give a shared task to a companion ("Ravi books the cab"). It works offline and syncs later, exactly like Packing. There are no due dates and no reminders: you chose a plain list, so the scope row is trimmed to match.

## Context

Trips come with small jobs that are not itinerary items and not packing: buy travel insurance, web check in, exchange money, book the cab. A group needs to see who is doing what, and each person needs a private place for their own jobs.

Spec 0002 reserved a `todos` record for this, shaped like packing items, with extra fields for notes and a due day. Spec 0013 (Packing) has since shipped everything this feature needs around it: the Shared and Mine split, privacy through `tripScope` (the scoped access helper), bulk add, Undo, leaver cleanup, offline queue and sync. The scope row first imagined due dates, overdue highlighting and a due day reminder. You decided against due dates, so none of that is built.

The app is a mobile first PWA (a web app you install on your phone), one person builds it, and the workflow level is Prototype, so copying a proven pattern beats inventing a new one. The trip bar already holds Today, Plan, Tickets, Packing and More; spec 0009 warned that it can only grow so far on a 360px phone.

## Requirements

**User stories**:
- As a traveller, I want a shared list of trip jobs, so the group knows what is still to do.
- As a planner, I want to give a shared task to a companion, so we know who is doing it.
- As a traveller, I want a private list of my own jobs, so my errands stay my business.
- As a traveller in a hurry, I want to add many tasks fast and tick them off with one tap.
- As a traveller with patchy signal, I want to add and tick tasks offline and trust they sync later.

**Acceptance criteria**:

*The screen*
- **AC-1**: The trip bar gets a sixth item, "To do", between Packing and More, opening `/trips/$tripId/todos`. It is there in every trip stage. The page has two tabs, "Shared" (the default) and "Mine". Each tab shows "X of Y done" for that whole list (not affected by the chip in AC-5).
- **AC-2**: A tab lists its open tasks as one flat list in `sortKey` order; a new task goes to the end. Each row has a checkbox and the text, and on the Shared tab a small avatar of the assignee when there is one. Tapping the text opens the task sheet (AC-9); tapping the checkbox marks it done.
- **AC-3**: Marking a task done moves it at once into a "Done (N)" section at the bottom, collapsed each time you open the page (the header toggles it and carries `aria-expanded`). Done tasks are struck through. On the Shared tab a done row also says "Done by <name>" (the person who ticked; a former member shows their saved name). Unticking returns the task to the open list at its old place. The section is hidden when nothing is done.
- **AC-4**: The Mine tab carries a short note with a lock icon, "Only you can see this list"; the Shared tab says "Everyone on the trip can see and edit this list". An empty list shows its own empty state and the add box (Shared: "Nothing to do yet", "Jobs the group shares, like booking the cab"; Mine: "Your own list", "Only you can see it"). Loading shows skeleton rows. A failed load shows the error state with Retry.
- **AC-5**: The Shared tab has an "Assigned to me" chip, off by default and not remembered. While on, both the open list and the Done section show only tasks assigned to you; if there are none the page says "Nothing is assigned to you".

*Adding*
- **AC-6**: Each tab has an add box at the top. Pressing Enter adds the task and keeps the box open and focused. The task appears at once, at the end of the open list. Empty or space only text adds nothing. There is no section picker and no due date.
- **AC-7**: Task text is trimmed, required, and at most 200 characters. A longer text is refused with "Keep it to 200 characters" under the field.
- **AC-8**: "Paste a list" in each tab's menu opens a sheet with a multi line box and a live count ("12 tasks"). Each non empty line becomes one task; a leading bullet or checkbox mark (`-`, `*`, `•`, `[ ]`, `[x]`) is stripped and the line is trimmed. One paste adds at most 100 tasks. If a line is over 200 characters, or the paste is over 100 lines, or it would pass the list limit in AC-13, nothing is added and the sheet says what to fix (for example "You can add 12 more tasks to this list; your paste has 40"). Otherwise all are added at once, in the order pasted.

*Editing, assigning, deleting*
- **AC-9**: The task sheet (a dialog from 768px) has: Text (required, up to 200), "Assigned to" (Shared tab only: None or any current member), and "Delete task". Saving sends only the fields you changed.
- **AC-10**: Any current member may assign a shared task to any current member, reassign it, or clear it. The Mine tab has no assignee. Assigning a person who has left the trip is refused. When a person leaves or is removed they are cleared as assignee on every shared task (AC-15).
- **AC-11**: "Delete task" deletes at once and shows a toast "Task deleted" with "Undo" for about 6 seconds. Undo creates the task again with the same id and fields, including its done state. Deleting a task that is already gone just refreshes the list.
- **AC-12**: Each tab's menu has "Reopen all done", on only when something is done. It asks "Reopen N tasks on the shared list?" (or "…on your list?") and on confirm sets every done task of that list to open. The shared list change is for the whole group.

*Rules and limits*
- **AC-13**: Each list holds at most 300 tasks: the shared list per trip, and your own list per person per trip. Going over answers "The shared list already has 300 tasks" (`409`) or "Your list already has 300 tasks".
- **AC-14**: Every current member can read, add, edit, tick and delete every shared task. A personal task can be read or changed only by its owner: every other person, including the trip owner, gets `404` for it, and it never appears in another person's list, sync or any other response. A non member gets `403`, a missing trip `404`, a task id from another trip `404`. To dos are never part of the shared itinerary or the invite preview, and create no reminders, notifications or Today entries.
- **AC-15**: When a person leaves or is removed, their personal tasks for that trip are deleted and they are cleared as assignee on shared tasks. Shared tasks they added or ticked stay; "Done by" keeps showing their name from the former members record.
- **AC-16**: Deleting a trip deletes all its tasks, shared and personal.

*Offline and sync*
- **AC-17**: Every to do action (add, paste, tick, edit, assign, delete, Undo, Reopen all done) works offline: it shows on screen at once, survives a restart, and goes through the existing waiting changes queue (spec 0011), in the order made within each trip. Task ids are made on the phone, so a retried create or paste makes no duplicates. An edit or tick on a task someone else deleted is dropped with the toast from spec 0011 AC-10.
- **AC-18**: Tasks are part of what the phone saves for each trip and part of every sync: your shared tasks and your own arrive with the trip, and the page opens with no signal. Every to do write, shared or personal, raises the trip's revision (spec 0011 AC-13).
- **AC-19**: Two people changing different fields of one task both keep their change; the same field keeps the later one. Two people ticking the same task leave it done, with the later person's name.

*Access and layout*
- **AC-20**: Checkboxes and rows have touch targets of at least 44px, work by keyboard, and carry a label like "Done: Book the cab"; a done task is shown by a check and a strike through, never by colour alone.
- **AC-21**: The six item trip bar fits a 360px wide phone with no clipped or overlapping items (only the active item shows its label, as today).

## Options considered

### Option 1: A To do tab with Shared and Mine, mirroring Packing (chosen)

A sixth pill opens a page with two tabs over a flat list, built on the `todos` shape from spec 0002 (minus the dropped fields), with quick add, paste and a Done section. The code mirrors the Packing files and shares only small pure helpers.

**Pros**:
- One tap from the trip; the privacy, offline and sync work is already proven by Packing.
- Packing stays untouched, so no risk to a shipped feature.

**Cons**:
- Some code is duplicated from Packing (roughly the same file set again).
- The trip bar grows to six items and must be checked at 360px.

### Option 2: One generic list engine behind Packing and To do

Pull both into one parameterised module and move Packing onto it.

**Pros**:
- Less code long term; one place to fix list bugs.

**Cons**:
- A refactor of a feature that just shipped, needing its own regression pass, for a Prototype tier project.

### Option 3: To do inside the More menu or a combined Lists tab

Keeps the bar at five items.

**Pros**:
- No bar growth.

**Cons**:
- More hides a list people open often, and a combined tab changes the Packing tab you just shipped.

## Decision

**Chosen option**: Option 1: A To do tab with Shared and Mine, mirroring Packing.

Add a trip scoped, personal `todos` collection (spec 0002 shape, trimmed), a REST surface under `/api/trips/:id/todos`, tasks inside the existing per trip sync, and a To do page with a quick add box, a paste sheet and a task sheet. No due dates, notes, sections or reminders.

### Decisions made in this spec (pick, why, runner up)

- **Fields trimmed from spec 0002.** `notes` and `dueDay` are not created. Why: you chose text and assignee only, and no due dates. Runner up: keep them unused; a later addition of an optional field needs no migration, so there is no cost to waiting.
- **Flat list, no sections.** Why: a to do list is short and worked top to bottom. Runner up: free text sections as in Packing.
- **One done tick for the group**, stored as `done` plus `doneBy`. Why: same rule as Packing. Runner up: per person ticks.
- **Done tasks move to a collapsed Done section.** Why: your choice; the open list shows what is left. Runner up: strike through in place.
- **Ticking is a field edit with last write wins** (spec 0011 AC-9); `doneBy` is the person who ticked and clears on untick.
- **No drag to reorder, no move between lists.** `ownerId` never changes after create, so a task cannot become shared or private. Why: avoids a privacy path and offline ordering clashes. Runner up: a "Move to Mine" action.
- **Paste and Reopen all done are one request each.** Why: one queued change, all or nothing.
- **Every to do write raises the trip revision**, including personal ones. Why: your other phone needs the change. Cost: a few kilobytes of re download for companions.
- **No assignment notification.** There are no reminders in this feature, so being assigned a task tells you nothing until you open the tab. Runner up: a bell entry on assignment, which is a separate feature.
- **The page stays fully editable in every trip stage.** Why: same as Packing.
- **Names shown** ("Done by", assignee avatar) come from the trip view's `members`, or `formerMembers` for people who left.
- **Code reuse.** Mirror the Packing files for schema, server, sync, app data, page and tests; share only the paste parser, text rule and `sortKeyBetween`. Why: no risk to shipped Packing. Runner up: one generic list engine.
- **Build approach.** The project default is not written down; this plan uses the same Skateboard slicing as 0013 (a usable list first, then richer).

## Rationale

The scope row asks for trip tasks with an owner, and the job is the same shape as Packing: a group list, a private list, quick entry, a tick, offline use. Spec 0002 already fixed the record and its privacy rule, and spec 0013 already proved the pattern in code, so copying it is the lowest risk way to ship. The deciding forces are privacy by construction (the server sets `ownerId` and every read goes through `tripScope`) and speed on a phone with weak signal (the offline queue from spec 0011).

Dropping due dates removes the only parts that needed new thinking: time zone handling, an overdue style, and a new reminder type in spec 0012's phone side rules. What is left is deliberately small. If due dates and reminders are wanted later, an optional `dueDay` field and a reminder type can be added without changing any stored task.

Mirroring rather than generalising costs some duplicate code, but Packing just shipped and a Prototype tier project gains more from leaving it alone than from tidier code.

## Feature design

**Data model sketch**: a new `todos` collection (the shape reserved in spec 0002, now written out and trimmed).

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id` | uuid (client UUIDv7) | yes | made on the phone |
| `tripId` | uuid → trips | yes | cascade on trip delete |
| `ownerId` | user id or null | yes (may be null) | null = shared list. Set = that person's private task. Set by the server from the session, never read from the client, never changes. |
| `text` | string ≤200 | yes | trimmed, not empty |
| `assigneeId` | user id or null | yes (may be null) | null on personal tasks. On shared tasks a current member. |
| `done` | boolean | yes | |
| `doneBy` | user id or null | yes (may be null) | the person who ticked when `done` is true; null otherwise |
| `sortKey` | string ≤64 | yes | fractional index (`shared/order.ts`); new task goes after the last task of the same list |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | |

Privacy map: shared tasks are `group`; personal tasks are `private` (rule from spec 0002); nothing is `public`. Schema `todoDoc` and its privacy map go in `shared/schema/todos.ts`; the collection is registered in `COLLECTIONS` as trip scoped and personal, so trip delete walks it. Index `{ tripId: 1, ownerId: 1 }` (reserved in spec 0002) goes in `server/indexes.ts`. Limit `LIMITS.todos = 300` per list. No migration, no backfill.

**State transitions**: a task is `done: false` or `true`. Anyone allowed to edit it may flip it at any time.

**API surface** (all under `/api/trips/:id`; every route checks membership first and reaches records only through `tripScope`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/todos` | GET | none | `TodoView[]` (shared plus your own) | member | 403, 404 |
| `/todos` | POST | `id` uuid (req), `list` `'shared' \| 'mine'` (req), `text` (req), `assigneeId` (opt, shared only) | `TodoView`, `201`; `200` when the id already exists in this trip and list | member | 400 validation or bad assignee, 409 at 300 or id taken elsewhere |
| `/todos/bulk` | POST | `list` (req), `items: { id: uuid, text }[]` (req, 1 to 100) | `TodoView[]`, `201`; existing ids returned as they are | member | 400 validation, 409 over the limit (nothing added) |
| `/todos/:todoId` | PATCH | any of `text`, `assigneeId` (null clears), `done` | `TodoView` | member | 400 bad assignee, 404 gone or not yours |
| `/todos/:todoId` | DELETE | none | `204` | member | 404 gone or not yours |
| `/todos/reopen` | POST | `list` (req) | `{ changed: number }` | member | 403, 404 |

`TodoView` is the task with `_id` as `id`, `list` (`'shared'` when `ownerId` is null, else `'mine'`) instead of `ownerId`, and without `tripId`. Request schemas live in `shared/schema/todos-api.ts`. `GET /todos` needs no paging: at most 300 shared plus 300 yours. `TodoView[]` also joins the sync payload as `SyncedTrip.todos` (spec 0011).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List | tasks for the page | `GET /todos`, or the synced copy, in query `['todos', tripId]` |
| List | which tab a task is on | `view.list` |
| List | order | `sortKey` ascending; done tasks in the Done section keep `sortKey` order |
| Count line | "X of Y done" | derived from the tab's list: `done` count over total, ignoring the chip |
| Row | assignee avatar and name | `assigneeId` looked up in the trip view's `members` (then `formerMembers`) |
| Done row | "Done by <name>" | `doneBy` looked up the same way (Shared tab only) |
| "Assigned to me" | which tasks stay | `assigneeId === session user id` |
| Add | id | client UUIDv7 when the task is made; reused by Undo |
| Add | `ownerId` | server: null for `list: 'shared'`, the session user id for `list: 'mine'` |
| Add | `sortKey` | server: `sortKeyBetween(lastKey, null)`, `lastKey` the highest `sortKey` on the same list |
| Add, bulk | the 300 limit | server count of the same list through `tripScope` |
| Paste | lines | textarea split on line breaks; blanks dropped; leading `-`, `*`, `•`, `[ ]`, `[x]` stripped; trimmed |
| Tick | `doneBy` | server: the session user id when `done` is true, null when false |
| Assign | choices | the trip view's current `members` |
| Assign | validity | server: id must be in `trip.members` (400 "That person is not on this trip") and the task must be on the shared list |
| Reopen all | which tasks | server: `done: true` tasks of that list (`ownerId` null or the session user) |
| Delete, Undo | the recreated task | the client holds the deleted task's values for 6 seconds |
| Offline | change labels | "Add 'Book the cab'", "Tick 'Book the cab'", "Edit …", "Delete …" in the "Didn't sync" list |

**Key invariants**:
- A personal task (`ownerId` set) is readable and writable only by its owner, and has `assigneeId` null.
- `ownerId` never changes after create, and the client never sends it.
- `doneBy` is set exactly when `done` is true.
- At most 300 tasks per list (shared: per trip; personal: per owner per trip), checked on create and paste.
- A shared task's `assigneeId` is null or a current member.
- No task field is ever in a public projection, the invite preview, the Today view or a notification.

**Security model**: group level data for the shared list, private data for personal tasks (spec 0002). Any current member may read and write every shared task. Every route checks membership, then reaches records only through `tripScope`, which filters to `ownerId` null or the caller and refuses writes with another person's `ownerId`; other people's personal ids therefore answer `404`. The trip owner has no extra reach. Task text is free text up to 200 characters, so log only ids, never text. No compliance scope.

**Configuration required**: none.

**Critical test scenarios** (each maps to an acceptance criterion):
- Happy path: add "Book the cab" on Shared, tick it, see it move to Done with "Done by <you>", untick, see it return. Verifies **AC-2**, **AC-3**, **AC-6**
- Privacy: A adds a personal task; B's `GET /todos`, B's sync, and B's `PATCH` and `DELETE` on its id show nothing or `404`; the trip owner gets the same. Verifies **AC-14**, **AC-18**
- Assign and leave: assign a shared task to Ravi; Ravi leaves; the task stays with no assignee and Ravi's personal tasks are gone. Verifies **AC-10**, **AC-15**
- Paste: a 12 line paste with bullets makes 12 tasks; a paste that passes 300 total, or has a 201 character line, adds nothing and says why. Verifies **AC-8**, **AC-13**
- Limit: the 301st task on a list answers `409`; the limit is per list and per person. Verifies **AC-13**
- Idempotent create: the same `id` sent twice makes one task; Undo recreates the same id with its done state. Verifies **AC-11**, **AC-17**
- Offline: add, tick and delete with no signal, restart, reconnect; changes arrive once and in order; an edit on a task a companion deleted is dropped with the toast. Verifies **AC-17**, **AC-19**
- Clash: A edits the text, B assigns the same task; both survive. A and B both tick it; it stays done. Verifies **AC-19**
- Reopen all done: confirms, then reopens only that list's done tasks. Verifies **AC-12**
- Auth: a stranger gets `403` on every route; a task id from another trip gets `404`. Verifies **AC-14**
- Trip delete: no tasks remain for the trip. Verifies **AC-16**
- Layout: the six item bar fits at 360px. Verifies **AC-21**

## Build plan

Skateboard (assumed, as in 0013): the first slice is a list you can already use end to end, then it gets faster and richer.

1. [x] Data and server: `shared/schema/todos.ts` and `shared/schema/todos-api.ts`, register `todos` in `COLLECTIONS`, add `LIMITS.todos`, the index in `server/indexes.ts`, the server module `server/todos/todos.ts` (list, idempotent create with the limit, patch with assignee and tick rules, delete, bulk, reopen) and `server/routes/todos.ts` mounted under `/trips/:id`. Every write raises the revision. Satisfies **AC-7**, **AC-10**, **AC-13**, **AC-14**, **AC-19**
2. [x] Sync and cleanup: add `todos` to `SyncedTrip` and `fullTrip` in `server/sync/sync.ts`; in `removeMemberCleanup` delete the leaver's personal tasks and clear them as assignee on shared ones (bump the revision when anything changed); confirm trip delete walks the new collection. Satisfies **AC-15**, **AC-16**, **AC-18**
3. [x] App data: `src/lib/todos.ts` (query `['todos', tripId]`, create, patch, delete with Undo, ordering helpers), register the query in `src/lib/offline-cache.ts`, the sync writes in `src/lib/sync.ts`, and the mutations with the offline queue. Reuse the paste parser and text rule from `src/lib/packing-rules.ts` and `shared/packing-rules.ts`. Satisfies **AC-17**, **AC-18**
4. [x] First usable page: the "To do" pill and route `/trips/$tripId/todos`, Shared and Mine tabs, count line, rows with checkbox and text, the Done section, the quick add box, empty, loading and error states, the lock note, and the six item bar check at 360px. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-6**, **AC-20**, **AC-21**
5. [x] Task sheet: edit text and assignee, delete with Undo, and the "Assigned to me" chip. Satisfies **AC-5**, **AC-9**, **AC-10**, **AC-11**
6. [x] Paste a list and Reopen all done (`/todos/bulk`, `/todos/reopen`, their sheet and confirm). Satisfies **AC-8**, **AC-12**, **AC-13**
7. [x] Tests and route checks: `scripts/check-todos.ts` (create, idempotent create, bulk, limits, assignee rules, privacy matrix, leaver cleanup, trip delete) and unit tests for paste parsing reuse and offline replay of to do changes. Satisfies **AC-8**, **AC-13**, **AC-14**, **AC-15**, **AC-16**, **AC-17**, **AC-19**

## Consequences

**Positive**:
- The group sees who is doing what, and each person keeps a private list, with privacy enforced by the server and not the screen.
- No new infrastructure; offline and sync come from what is built.
- Small scope: no date handling, no new reminder type.

**Negative / tradeoffs**:
- No due dates means nothing stands out as late and nothing reminds anyone; a task can sit forgotten until someone opens the tab.
- No notification when you are assigned a task.
- A similar trip starts from an empty list; no copy between trips, and no move between Shared and Mine.
- Duplicated code next to Packing, and the trip bar grows to six items.
- A personal write raises the trip revision, so a companion's next sync downloads that trip once for no visible change.
- Last write wins on a tick: two people ticking at once show only the later name.

**Neutral**:
- Spec 0002's reserved `todos` row and the schema comment in `shared/schema/index.ts` still list `notes` and `dueDay`; both need a small edit.
- Sync payload grows by up to 600 small rows per trip per person.

## Follow-up

- [ ] Update scope row #14: remove the due date, overdue and reminder wording from the description and "Done when". This skill does it once, right after you confirm this spec.
- [ ] `/sync` after the build: note in spec 0002 that `todos` has no `notes` or `dueDay`, and fix the comment in `shared/schema/index.ts`.
- [ ] Check the six item trip bar on a 360px phone while building slice 4; shorten a label if needed.
- [ ] If forgetting tasks becomes a problem, add an optional `dueDay` and a to do reminder type to spec 0012's rules as a new feature. Spec 0013 also noted "pack tonight" reminders as belonging here; that stays out of scope too.
