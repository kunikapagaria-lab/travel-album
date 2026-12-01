# 0009. Trip contacts

**Date**: 2026-12-01
**Status**: Accepted

## Summary

Each trip gets a list of the people you need on the road: drivers, hotels, guides and emergency numbers, with one tap to call or open WhatsApp. The list lives in the Tickets tab, which becomes "Tickets & contacts", grouped by role with emergency first. A contact can be linked to a day or a booking, and then it also shows as a small strip on that day in Plan and as a block in that booking's details. The data model already exists from spec 0002, so this is screens, routes and one missing cleanup rule.

## Context

On a trip, the numbers that matter (the driver picking you up, the hotel desk, a local guide, an emergency line) end up scattered across WhatsApp chats and booking emails, and finding the right one in a hurry, often with a weak signal, is the real problem. The group needs one shared place for them, reachable in a couple of taps, with the call or chat a single tap away.

Spec 0002 already fixed the record: a `contacts` collection tied to a trip, with a name, one of five roles, one E.164 phone number, a WhatsApp flag, notes, and an optional link to a day, a booking or an itinerary item. Contacts are group level data and never appear on the shared itinerary. A date change already clears links to days that no longer exist. What is undecided is everything a person touches: where the list lives in a trip whose pill bar already holds Today, Plan, Tickets and More; how a linked contact shows on its day and its booking; how the form handles numbers from other countries; and what deleting feels like.

The app is mobile first, India first (one time zone, +91 default), and built by one person at the Prototype tier, so a new screen pattern costs more than reusing an existing one.

## Requirements

**User stories**:
- As a traveller, I want the driver's and hotel's numbers in one place in the trip, so I can call them in a hurry without digging through chats.
- As a planner, I want to link a contact to the day or booking it belongs to, so it shows up right where it's needed.
- As a member on a phone, I want to add a contact from my phone book in a tap, so I don't retype numbers.

**Acceptance criteria**:

*The list*
- **AC-1**: The Tickets tab is titled "Tickets & contacts" (the pill keeps the short label "Tickets"). Under the bookings, before the Past bookings, a "Contacts" section lists every contact of the trip grouped by role in this order: Emergency, Driver, Hotel, Guide, Other, names A to Z inside a group (case and accents ignored). Empty groups are hidden. The "Only mine" bookings filter does not affect contacts.
- **AC-2**: Each contact row shows the role icon, the name, a meta line (the formatted number, then the link such as "Day 3 · Wed 4 Mar" or the booking's title, then the first line of the notes), and on the right a Call button and, when the contact has WhatsApp, a WhatsApp button. Tapping the rest of the row opens the contact in the edit sheet.
- **AC-3**: Call opens the phone dialer with the number (`tel:+919876543210`). WhatsApp opens a chat with that number (`https://wa.me/919876543210`) in a new tab or the app. Both are real links with an `aria-label` like "Call Raju" and "WhatsApp Raju".
- **AC-4**: With no contacts, the section shows "No contacts yet" with one line ("Drivers, hotels, guides and emergency numbers for the trip") and an "Add contact" button. The section header always has an "Add contact" action when there are contacts. Loading shows skeleton rows; a failed load shows the error state with Retry.

*Adding and editing*
- **AC-5**: "Add contact" opens a sheet (dialog from 768px) with: Name (required, up to 120 characters), Role (Driver, Hotel, Guide, Emergency, Other; default Driver), Phone (required), Has WhatsApp (switch, on by default for a new contact), Link to (None, a day of the trip, or one of the trip's bookings; default None), and Notes (optional, up to 5,000 characters). Saving creates it and closes the sheet; it appears in its group at once.
- **AC-6**: Phone accepts what people type: spaces, dashes, dots and brackets are ignored; a number starting with `+` or `00` keeps its country code; a 10 digit number, optionally starting with 0, 91 or 0091, becomes +91. Anything else shows "Enter a 10 digit Indian number, or start with + and the country code" under the field. The hint under the field reads "Indian numbers as is. Other countries: start with + and the code." The number is stored in E.164 form.
- **AC-7**: Where the browser offers the Contact Picker (Chrome on Android), the sheet shows "Pick from your contacts"; choosing one fills Name and Phone (the first number, normalized as in AC-6; if it can't be normalized it is put in the field as is with the AC-6 message). Elsewhere the button is not shown. Nothing from the phone book is stored or sent except what you save.
- **AC-8**: Editing sends only the fields you changed, so two members changing different fields both keep their change; the same field keeps the later save. Saving edits to a contact a companion has deleted shows "Someone deleted this contact" with "Save as new" (creates a new contact from the sheet's values) and "Discard".
- **AC-9**: A booking's details sheet has a "Contacts" block listing the contacts linked to it (same row as AC-2) and an "Add contact" button that opens the sheet with Link to set to that booking. With none linked, the block shows only the button.
- **AC-10**: Each day in Plan shows the contacts linked to that day as a strip of compact chips under the day title (role icon, name, a Call button; tapping the name opens the edit sheet), plus a small "Add contact" button on the day that opens the sheet with Link to set to that day. A day with no linked contacts shows only the button, in the day's header actions.

*Deleting and limits*
- **AC-11**: The edit sheet has "Delete contact". It deletes at once and shows a toast "Contact deleted" with "Undo" for about 6 seconds; Undo creates it again with the same id and fields. Deleting a contact that is already gone just refreshes the list.
- **AC-12**: Deleting a booking clears the link of every contact linked to it (the contact stays, now unlinked). Deleting an itinerary item does the same for any contact linked to that item. A date change that removes a day already clears day links (spec 0002, AC-6).
- **AC-13**: A trip holds at most 200 contacts; the 201st answers "This trip already has 200 contacts" (`409`) and the sheet stays open with that message.

*Access and states*
- **AC-14**: Every current member can read, add, edit and delete every contact. A non member gets `403`, a missing trip `404`; a contact id from another trip, or a link to a day outside the trip or a booking of another trip, gets `404` or `400` respectively. Contacts never appear on the shared itinerary or the invite preview.
- **AC-15**: Offline, saves, deletes and Undo are blocked with "You're offline. Connect to save."; contacts already loaded stay visible and Call and WhatsApp still work.

## Options considered

### Option 1: A section in the Tickets tab (chosen)

Contacts live under the bookings in Tickets, renamed "Tickets & contacts", plus small surfaces on Plan days and in booking details.

**Pros**:
- Tickets is already the trip's "what I need on the road" wallet; contacts belong next to the booking references.
- No new pill; the bar stays at four items, which fit on the smallest phones.
- Reuses the Tickets loading, empty and error patterns.

**Cons**:
- Contacts sit below the bookings, so a long trip means scrolling to reach them.
- The tab now does two jobs; its name gets longer.

### Option 2: A fifth pill tab, "Contacts"

**Pros**:
- One tap from anywhere in the trip.
- A clean screen with one job.

**Cons**:
- Five pills crowd a 360px phone, and the active pill's label no longer fits beside four icons.
- Every later feature (packing, to dos, budget) will want a tab too; this sets the precedent of growing the bar.

### Option 3: A page under More

**Pros**:
- Simplest; no change to Tickets or the pill bar.

**Cons**:
- Hardest to reach in a hurry, which is the moment contacts matter.

## Decision

**Chosen option**: Option 1: Contacts as a section of the Tickets tab, with linked contacts surfaced on their Plan day and in their booking's details.

Add a contacts REST surface under `/api/trips/:id/contacts` on the existing Hono API, built on spec 0002's schema, membership check and `tripScope`, a `['contacts', tripId]` query in the app, a `ContactSheet` form, a `ContactRow` and `ContactChip`, and the link cleanup on booking and item delete.

### Decisions made in this spec (pick, why, runner up)

- **Pill label stays "Tickets"; the screen title says "Tickets & contacts".** Why: the pill bar shows the active label beside icons, and "Tickets & contacts" would not fit on a 360px phone. Runner up: rename the pill too.
- **Contacts section position:** after "Next up" and the upcoming bookings, before "Past". Why: upcoming bookings and contacts are what you need on the road; past bookings are reference. Runner up: contacts at the top.
- **One list endpoint, no pagination.** `GET /contacts` returns all of a trip's contacts (at most 200, small rows). Why: the cap bounds it and every surface (list, Plan, booking details) reads the same cached list. Runner up: per day and per booking queries, more requests for no gain.
- **Server checks link targets.** A `day` link must be within the trip dates; a `booking` link must be a booking of the same trip (`400` otherwise, "That booking is gone" when it was deleted meanwhile). Why: spec 0002's invariant that a link points inside the trip.
- **Create is idempotent by client id**, like bookings and items: the client makes the UUIDv7, a repeat with the same id returns the existing contact (`200`), and Undo reuses it. Why: safe retries and a trivial Undo.
- **Undo is a create, not a restore.** Why: no soft delete or trash state; the client holds the deleted contact's values for 6 seconds.
- **Link cleanup in the same transaction** as the booking or item delete (`updateMany` setting `link: null` where `link.kind` and `link.id` match). Why: no dangling links, no cleanup job.
- **Phone formatting for display:** `formatPhone(e164)`, Indian numbers as "+91 98765 43210", others as "+<country code> <rest in groups of 3 or 4>" by a simple rule (no library). Why: readable without adding libphonenumber (about 150 KB). Runner up: show E.164 raw.
- **WhatsApp link** is `https://wa.me/<E.164 without +>`. Why: the documented universal link; opens the app on phones and WhatsApp Web on laptops.
- **Contact Picker** via `navigator.contacts.select(['name', 'tel'], { multiple: false })`, feature detected with `'contacts' in navigator && 'ContactsManager' in window`. Why: no permission prompt beyond the picker itself, nothing stored.
- **Role icons** from the existing `CONTACT_ICONS` registry; role labels from a new `CONTACT_ROLE_LABELS` map in `src/lib/contacts.ts`.

## Feature design

**Data model sketch**: unchanged from spec 0002.

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id` | uuid (client UUIDv7) | yes | |
| `tripId` | uuid → trips | yes | |
| `name` | string ≤120 | yes | trimmed |
| `role` | `driver \| hotel \| guide \| emergency \| other` | yes | |
| `phone` | E.164 | yes | normalized by `normalizePhone` (`shared/phone.ts`) |
| `hasWhatsApp` | boolean | yes | |
| `notes` | string ≤5,000 | yes, may be empty | |
| `link` | `{ kind: 'day', day } \| { kind: 'booking', id } \| { kind: 'item', id } \| null` | yes | the form offers day and booking only; `item` links stay valid and are cleaned up |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy` | | yes | |

Index `{ tripId: 1 }` exists (spec 0002). Limit 200 per trip (`LIMITS.contacts`). No migration.

**API surface** (all under `/api/trips/:id`, every route checks membership first, records reached only through `tripScope`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/contacts` | GET | none | `ContactView[]` | member | 403, 404 |
| `/contacts` | POST | `id` uuid (req), `name` (req), `role` (req), `phone` (req, any typed form; normalized server side), `hasWhatsApp` (req), `notes` (opt, default ''), `link` (opt, null) | `ContactView`, `201`; `200` when the id already exists in this trip | member | 400 validation or bad link, 409 at 200 contacts or id taken by another trip |
| `/contacts/:contactId` | PATCH | any of the fields above except `id` | `ContactView` | member | 400, 404 gone |
| `/contacts/:contactId` | DELETE | none | `204` | member | 404 gone |
| (existing) `/bookings/:bookingId` | DELETE | | also clears contact links to it | member | |
| (existing) item delete | DELETE | | also clears contact links to it | member | |

`ContactView` is the contact with `_id` as `id`, without `tripId`. Shared request schemas live in `shared/schema/contact-api.ts` (`createContactInput`, `patchContactInput`, `contactLinkInput` with only `day` and `booking` kinds accepted from the client).

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List | contacts | `GET /contacts` → query `['contacts', tripId]` |
| List | group order | constant `ROLE_ORDER = ['emergency', 'driver', 'hotel', 'guide', 'other']` in `src/lib/contacts.ts` |
| List | name order | `localeCompare(name, 'en', { sensitivity: 'base' })` |
| Row | role icon, role label | `CONTACT_ICONS[role]` (`src/lib/icons.ts`), `CONTACT_ROLE_LABELS[role]` |
| Row | formatted number | `formatPhone(phone)` |
| Row | link text, day | `formatDayLabel(day)` and day number `daysBetween(trip.startDay, day) + 1` from the trip view |
| Row | link text, booking | booking `title` from the `['bookings', tripId]` query; missing booking shows no link text |
| Call | link | `tel:${phone}` |
| WhatsApp | link, visibility | `https://wa.me/${phone.slice(1)}`, shown when `hasWhatsApp` |
| Form | default role, WhatsApp | `driver`, `true` (new contact) |
| Form | day choices | `dayRange(trip.startDay, trip.endDay)` |
| Form | booking choices | the `['bookings', tripId]` query, by start |
| Form | prefilled link | `{ kind: 'booking', id }` from the booking details sheet; `{ kind: 'day', day }` from a Plan day |
| Form | normalized phone | `normalizePhone(input)` (`shared/phone.ts`, default +91), client for the message, server again on save |
| Picker | name, phone | `navigator.contacts.select(['name','tel'])` first result: `name[0]`, `tel[0]` |
| Plan day | linked contacts | the contacts query filtered by `link.kind === 'day' && link.day === day` |
| Booking details | linked contacts | the contacts query filtered by `link.kind === 'booking' && link.id === booking.id` |
| Create | id | client UUIDv7 when the sheet opens; reused by Undo |
| Create | 200 limit | `LIMITS.contacts` counted with `tripScope` |
| Booking or item delete | cleared links | `contacts.updateMany({ tripId, 'link.kind': kind, 'link.id': id }, { $set: { link: null } })` in the delete transaction |

**Key invariants**:
- Every contact's `phone` matches E.164; every `link` points to a day inside the trip dates or a booking or item of the same trip, or is null.
- At most 200 contacts per trip, checked on create.
- Deleting a booking or item leaves no contact linked to it.
- No contact field is ever in a public projection (its privacy map is all `group`).

**Security model**: group level data (spec 0002). Any current member may read and write every contact; routes check membership, then reach records only through `tripScope`, so ids from another trip answer `404`. Phone numbers are personal data of third parties; they stay within the trip's members and are never logged (log only ids). The Contact Picker returns data only for the one contact the person chooses, and only what they save is sent.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: add "Raju", driver, "098765 43210", linked to day 2 → stored `+919876543210`, shows under Driver, as a chip on day 2, Call opens `tel:+919876543210`, WhatsApp opens `wa.me/919876543210`. Verifies **AC-1**, **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-10**
- Booking link: add from a booking's details → linked; delete the booking → the contact remains, unlinked. Verifies **AC-9**, **AC-12**
- Clash: A edits a contact, B deletes it, A saves → message, Save as new works. Verifies **AC-8**
- Limit: the 201st create answers 409 with the message. Verifies **AC-13**
- Auth: a stranger gets 403 on every route; a contact id from another trip gets 404; a link to another trip's booking gets 400. Verifies **AC-14**
- Undo: delete then Undo restores the same id and fields. Verifies **AC-11**

## Build plan

Skateboard: the first slice is a usable shared contact list; then it spreads to Plan and bookings.

1. [x] Shared request schemas (`shared/schema/contact-api.ts`), the server module (`server/contacts/contacts.ts`: list, idempotent create with the 200 limit and link checks, patch, delete) and routes (`server/routes/contacts.ts`, mounted under `/trips/:id`). Satisfies **AC-5**, **AC-6**, **AC-8**, **AC-13**, **AC-14**
2. [x] App data (`src/lib/contacts.ts`: query, create, patch, delete with Undo, `ROLE_ORDER`, labels, `formatPhone`, `groupContacts`), `ContactRow` and the Contacts section in Tickets (title "Tickets & contacts"), with empty, loading and error states. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-15**
3. [x] `ContactSheet` (all fields, phone hint and message, Link to picker, Contact Picker button when supported, edit clash, delete with Undo). Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-11**, **AC-13**
4. [x] Linked surfaces: the Contacts block and "Add contact" in the booking details sheet, the chip strip and "Add contact" on Plan days. Satisfies **AC-9**, **AC-10**
5. [x] Link cleanup on booking and item delete, in their transactions. Satisfies **AC-12**
6. [x] Route check script `scripts/check-contacts.ts` (create, normalize, idempotent create, limit, link checks, cleanup on booking delete, permission matrix) and unit tests for `formatPhone`, `groupContacts` and `normalizePhone` edge cases. Satisfies **AC-6**, **AC-12**, **AC-13**, **AC-14**

## Consequences

**Positive**:
- The numbers you need on the road sit next to the tickets, one tap from a call or chat.
- No schema change; spec 0002's model holds as designed.
- Links put a contact exactly where it's needed (its day, its booking) without duplicating it.

**Negative / tradeoffs**:
- The Tickets tab grows longer and does two jobs; on a trip with many bookings, contacts need a scroll.
- One phone number per contact; a hotel with a front desk and a manager needs two contacts.
- The phone book picker works only in Chrome on Android; iPhone and laptop users type numbers.
- Display formatting for non Indian numbers is approximate (simple grouping, not each country's real format).

**Neutral**:
- Booking and item deletes gain a contact cleanup step in their transactions.
- Today view (#10) can reuse `ContactRow` for "the next contact in one tap".

## Follow-up

- [ ] Spec 0007's Tickets wording ("the Tickets tab") now reads "Tickets & contacts" on screen; update its AC-1 description when it is next touched.
- [ ] Item linked contacts exist in the model but have no UI; decide with Today view (#10) whether a guide can be linked to one activity.
- [ ] Offline reading of contacts (cached list) comes with Install & offline use (#11).

## Rationale

Contacts matter most in a hurry, so the deciding force is reach without clutter. A fifth pill would give one tap reach but breaks the pill bar's fit on small phones and invites every later list to claim a tab; a page under More is the opposite failure, out of reach at the moment it's needed. The Tickets tab is already where the group keeps what they need on the road, so placing contacts there, and surfacing linked ones on their day and booking, gives two routes to the right number with no new navigation. The engineer chose this placement, the role grouping with emergency first, Call and WhatsApp actions, day and booking links, an Undo on delete matching itinerary items, typed numbers with + for other countries, and the phone book picker where supported. Everything else follows the patterns bookings and items already use (idempotent client ids, changed fields only, Save as new on a clash), so the feature adds screens, not new rules.
