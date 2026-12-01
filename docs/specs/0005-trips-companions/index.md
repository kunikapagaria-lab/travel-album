# 0005. Trips and companions

**Date**: 2026-11-30
**Status**: Accepted

## Summary

Home becomes your trips list, grouped into happening now, upcoming and past. You create a trip in a sheet (name, places, dates, cover), open it to a trip page with its cover header and the bottom pill bar, and invite friends by sharing a link. A friend who opens the link sees a small preview of the trip, signs up if needed, and taps Join. Any member can edit the trip's details; only the owner can delete the trip, remove people, reset the link or hand over ownership, and members can leave.

## Rationale

Reasoning and the options compared: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a trip organiser, I want to make a trip in a few taps and send my friends one link, so that we plan it together.
- As a friend, I want to open that link, see which trip it is, and join without fuss, even if I've never used the app.
- As a member, I want to fix the trip's name, dates or cover myself, without asking the organiser.
- As the owner, I want to remove someone, reset a leaked link, or pass the trip on, and nobody else should be able to delete it.

**Acceptance criteria**:
- **AC-1**: Home (`/`) lists every trip you are a member of, in three groups by stage (spec 0002 `tripStage`, India time): "Happening now" (big cover cards), "Upcoming" (soonest start first), "Past" (latest start first, smaller cards). A group with no trips is hidden. Each card shows the cover, name, date range, places, and up to 4 member avatars plus "+N". With no trips at all, an empty state with a "New trip" button shows instead.
- **AC-2**: "New trip" opens a sheet (dialog from 768px) with Name (required, up to 120 characters), Places (optional chips, up to 20, each up to 120 characters), Start and End day (required; end on or after start; at most 60 days; past dates allowed), and Cover (a picker, starting on a random preset). Saving creates the trip with you as owner, the four default categories, currency INR and a fresh invite link, and opens it.
- **AC-3**: Creating is safe to retry: sending the same new trip twice (same device made ID) makes one trip, and the second request returns it.
- **AC-4**: Opening a trip (`/trips/<id>`) shows its cover header (name, date range, places, member avatars, a back link to home) and the pill bar with Today, Plan, Tickets and More. Today shows where the trip stands ("Starts in 12 days", "Day 3 of 7", "Ended 4 Mar"), the members, and an Invite button. Plan and Tickets show "Coming soon" until #7 and #8. More holds Trip details, Members, Invite and the leave or delete actions.
- **AC-5**: Any member can edit name, places, dates and cover from More > Trip details. Only changed fields are sent, so two members changing different fields both keep their change; the same field keeps the later save.
- **AC-6**: When a date change would move or drop scheduled items (the trip length changes, or a scheduled item falls outside the new range), saving asks "Shift everything with the new start" or "Keep items on their dates (items outside become Not scheduled)". When no item is affected, it saves without asking.
- **AC-7**: Any member can share the invite link: on phones the system share sheet with "Join our trip <name> on Trip Album" and the link; everywhere a "Copy link" button that toasts "Link copied". Only the owner sees "Reset link", which asks to confirm and makes the old link stop working.
- **AC-8**: Opening `/join/<token>` signed out shows the cover, trip name, date range and "N people going" (no member names, no places) with "Sign up to join" and "Sign in"; after signing up or in you return to the same invite. A bad or reset link shows "This invite link doesn't work anymore. Ask for a new one."
- **AC-9**: Opening a valid invite signed in shows the same preview and a "Join trip" button; tapping it adds you as an editor and opens the trip. If you are already a member, the link takes you straight into the trip. A trip with 20 members shows "This trip is full (20 people)." and no Join button. Two joins at the same moment never add anyone twice or go over 20 (spec 0002 AC-12).
- **AC-10**: More > Members lists each member with avatar, name, email and role (Owner or Editor). The owner can, per member: "Make owner" (confirm; you become an editor) and "Remove from trip" (confirm; they lose access at once, and the invite link is reset).
- **AC-11**: An editor can "Leave trip" (confirm) and lands on home. The owner cannot leave while others remain; their More shows "Hand over ownership to leave". An owner who is the only member sees only "Delete trip".
- **AC-12**: Only the owner can "Delete trip". The dialog says it removes the trip and everything in it for everyone, and the red Delete button works only after typing the trip name (spaces at the ends and letter case ignored). Deleting lands on home with a toast "Trip deleted".
- **AC-13**: Opening a trip you are not a member of (removed, left, or never joined) shows "You're not in this trip" with "Go to my trips"; a trip that doesn't exist (deleted) shows "This trip doesn't exist anymore". Either way it disappears from home on the next load.
- **AC-14**: With no internet, every save button in this feature (create, edit, invite reset, join, remove, leave, hand over, delete) is disabled with "You're offline. Connect to save."; trips already opened stay readable from the cache.
- **AC-15**: Every trip route checks membership on the server (spec 0002 `requireTripMember`): non members get 403, missing trips 404, and owner only actions 403 for editors, whatever the screen shows.

## Decision

**Chosen option**: Option 1: A trips REST surface on the existing Hono API built on spec 0002's membership module, a public read only invite preview, and file routes for home, the trip page and `/join/$token`.

Every rule that touches membership goes through `server/membership.ts` (already built in #3); this feature adds the routes, the trip create and patch logic, and the screens.

## Feature design

**Data model sketch**: no new collections or fields. The `trips` document is exactly spec 0002's (`name`, `destinations`, `startDay`, `endDay`, `currency`, `cover`, `members`, `formerMembers`, `inviteToken`, `days`, `categories`, `stageOverride`, authorship). Indexes already exist (`members_userId_startDay`, `inviteToken_unique`).

A new trip is written as: `_id` from the request (UUIDv7 made on the device), `members: [{ userId: me, role: 'owner', joinedAt: now }]`, `formerMembers: []`, `inviteToken: newInviteToken()`, `days: {}`, `categories` = `DEFAULT_CATEGORIES` each with a new UUIDv7 `id`, `currency: 'INR'`, `stageOverride: null`, `createdAt = updatedAt = now`, `createdBy = updatedBy = me`. The whole document is checked with `tripDoc` before insert.

**State transitions**: membership follows spec 0002: `invited (has link)` → Join → `editor` → (owner hands over) → `owner`; `editor` → leave or removed → `former member` (in `formerMembers`); a former member can join again only with the current link. Trip: `exists` → delete (owner) → `gone` (cascade deletes its records).

**API surface** (all under `/api`, JSON, the standard error body from `shared/errors.ts`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/trips` | GET | none | `TripCard[]`: `{ id, name, destinations, startDay, endDay, cover, stage, memberCount, members: { userId, name, image }[] (first 4) }` | signed in | none |
| `/trips` | POST | `id` (uuid, req), `name` (req), `destinations` (req, may be empty), `startDay`, `endDay` (req), `cover` (req) | `TripView` | signed in | 400 validation; 409 if the id exists and is not your trip |
| `/trips/:id` | GET | none | `TripView`: the trip's group level fields + `members: MemberProfile[]` (current only) + `myRole` + `stage` | member | 403, 404 |
| `/trips/:id` | PATCH | any of `name`, `destinations`, `cover`, `startDay`, `endDay`; `dateMode?: 'shift' \| 'trim'` | `TripView` | member | 400 validation; 409 `conflict` with `fields.dateMode = 'required'` and `fields.affected = '<n>'` when items would move and no `dateMode` was sent |
| `/trips/:id` | DELETE | none | 204 | owner | 403, 404 |
| `/trips/:id/invite/reset` | POST | none | `{ inviteToken }` | owner | 403 |
| `/trips/:id/members/:userId` | DELETE | none | `TripView` | owner, not themselves | 403, 404 (not a member), 409 (removing the owner) |
| `/trips/:id/leave` | POST | none | 204 | member who is not the owner | 409 "Hand over ownership first" |
| `/trips/:id/owner` | POST | `userId` (req, a current member) | `TripView` | owner | 403, 409 (not a member) |
| `/invites/:token` | GET | none | `{ name, startDay, endDay, cover, memberCount, full: boolean, memberTripId: string \| null }` | public; reads the session if a cookie is present | 404 bad or reset token |
| `/invites/:token/join` | POST | none | `{ tripId }` | signed in | 404 bad token, 409 full; already a member returns 200 with `tripId` |

`TripView` never includes another member's private data; `inviteToken` is included (group level, AC-7).

The session guard (spec 0004, `server/guard.ts`) gains an "optional session" path list: `GET /api/invites/:token` reads the session when a cookie is present but never answers 401.

**App routes** (TanStack file routes):
- `src/routes/_app/index.tsx`: the trips list (replaces the placeholder home; the system check moves to `/dev/ui`).
- `src/routes/_app/trips/$tripId.tsx`: layout with the `Hero` header (`size="header"`, `back` to `/`) and `AppShell nav` with the `PillNav` (Today, Plan, Tickets, More).
- `src/routes/_app/trips/$tripId/index.tsx` (Today), `plan.tsx`, `tickets.tsx`, `more.tsx`.
- `src/routes/join.$token.tsx`: public (outside `_app`), the invite preview and Join.
- Sheets and dialogs: `TripFormSheet` (create and edit), `DateModeDialog`, `InviteSheet`, `DeleteTripDialog` (type to confirm), plus `ConfirmDialog` for remove, make owner, leave and reset link.

**Query keys** (TanStack Query): `['trips']` (list), `['trip', id]` (view), `['invite', token]` (preview). Every mutation updates or invalidates the affected keys; leave, remove of yourself and delete also remove `['trip', id]`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Trips list | which trips | `listMyTrips(user.id)` (spec 0002), `user.id` from the session |
| Trips list | group (now, upcoming, past) | `tripStage(trip, now)` from `shared/time.ts` (India time, honours `stageOverride`) |
| Trips list | member avatars | first 4 of `trip.members`, names and images from `user` via `userIdFilter`; `memberCount = members.length` |
| Card and header | date range text | new `formatDayRange(startDay, endDay, today)` in `shared/time.ts`: "Wed 4 Mar to Mon 9 Mar", adding the year when it isn't the current year (India time) |
| Create | trip ID | UUIDv7 made on the device (spec 0001), sent as `id` |
| Create | starting cover | random pick from `COVER_PRESETS` on the device when the sheet opens |
| Create | owner, categories, currency, invite token | the session user; `DEFAULT_CATEGORIES` with new UUIDv7 ids; `'INR'`; `newInviteToken()` |
| Edit | fields to send | the form compares its values with the loaded `TripView` and sends only the changed ones |
| Edit dates | whether to ask shift or keep | server: 409 with `fields.affected` when the length changes or scheduled items fall outside the new range (count from `items`; 0 until #7) |
| Edit dates | what happens to items | `rescheduleForNewDates(tripId, start, end, dateMode)` (spec 0002), `'shift'` or `'trim'` |
| Today | "Starts in N days" / "Day N of M" / "Ended <day>" | `todayIst()`, `daysBetween`, `startDay`, `endDay` from `shared/time.ts` |
| Invite | the link | `${window.location.origin}/join/${trip.inviteToken}` |
| Invite | share text | fixed: "Join our trip <name> on Trip Album" |
| Invite | share sheet or copy | `navigator.share` when present, else copy only |
| Join preview | name, dates, cover, count, full | `getInvitePreview(token)` (spec 0002) plus `full = memberCount >= LIMITS.members` |
| Join preview | already a member | `memberTripId`: the trip id when the session user is in `members`, else null |
| Members | name, email, image, role | `memberProfiles(trip)` (spec 0002), current members only |
| Members | which actions show | `myRole` from `TripView`; the server checks again |
| Delete | the name to type | `trip.name`; compared trimmed and case insensitive |
| Lost access | which message | API status: 403 → not in this trip, 404 → doesn't exist |
| Offline | disabled saves | `useOnline()` (spec 0004) |

**Key invariants**:
- Exactly one owner, 1 to 20 members, no one listed twice (spec 0002 `tripDoc`, and the single conditional updates in `membership.ts`).
- Membership is checked on the server for every trip route; the client hiding a button is never the protection.
- The invite preview returns only `name`, `startDay`, `endDay`, `cover`, `memberCount`, `full`, `memberTripId`; never member names, places, the token's trip id for non members, or anything else.
- Removing a member resets the invite token in the same update (spec 0002 AC-11).
- A trip's dates stay within 60 days, end on or after start; `days` keys stay inside the dates after any date change (the reschedule module drops or moves them).

**Security model**:
- Signed in: list, create, join. Member (owner or editor): view, edit details, share the link. Owner: delete, remove members, reset the link, hand over. Editor: leave.
- Public: only `GET /api/invites/:token`, and only the fields above. The token is 32 random bytes, so it cannot be guessed; resetting it cuts off anyone holding the old link.
- Member emails are visible to the group (spec 0002), never on the invite preview.
- No regulated data.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: create a trip, see it under Upcoming, open it, copy the invite link; a second account opens the link signed out, signs up, returns to the invite, joins, and both see the trip with two members. Verifies **AC-1**, **AC-2**, **AC-4**, **AC-7**, **AC-8**, **AC-9**
- Failure case: two accounts join a trip with 19 members at the same moment; one joins and the other sees "This trip is full". Retrying the same create twice makes one trip. Verifies **AC-3**, **AC-9**
- Auth: an editor calling delete, remove or reset gets 403; a removed member opening the trip sees "You're not in this trip" and the old invite link shows "doesn't work anymore". Verifies **AC-10**, **AC-13**, **AC-15**

## Build plan

The project builds Skateboard style: first the thinnest whole that a group can use (make a trip, see it, invite, join), then editing, member management and the edges.

1. Server: `GET /trips`, `POST /trips` (idempotent on `id`), `GET /trips/:id` with `TripView`, `formatDayRange` in `shared/time.ts`, shared request schemas in `shared/schema/trip-api.ts`. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-15**
2. App: trips list on home (groups, cards, empty state), `TripFormSheet` for create, the trip layout with hero and pill bar, Today, and Plan and Tickets placeholders. Move the system check to `/dev/ui`. Satisfies **AC-1**, **AC-2**, **AC-4**
3. Invites: optional session paths in the guard, `GET /invites/:token`, `POST /invites/:token/join`, the `/join/$token` page (signed out and signed in), `InviteSheet` with share and copy. Satisfies **AC-7**, **AC-8**, **AC-9**
4. Edit: `PATCH /trips/:id` with the affected count and `dateMode`, More > Trip details with the changed fields diff and `DateModeDialog`. Satisfies **AC-5**, **AC-6**
5. Members: More > Members, remove, make owner, leave, reset link, with their routes and confirms. Satisfies **AC-7**, **AC-10**, **AC-11**
6. Delete: `DELETE /trips/:id` with `deleteTripCascade`, `DeleteTripDialog` with type to confirm. Satisfies **AC-12**
7. Edges: lost access states on the trip layout, offline disabled saves across the feature, cache updates on every mutation. Satisfies **AC-13**, **AC-14**
8. Tests: route tests for the permission matrix (member, editor, owner, stranger), idempotent create, PATCH diff and the date mode 409, invite preview fields only, join twice; unit tests for `formatDayRange` and the Today status text. Satisfies **AC-3**, **AC-6**, **AC-8**, **AC-9**, **AC-15**

## Consequences

**Positive**:
- All membership rules already live in one tested module; this feature only exposes them, so they cannot drift.
- A group can be planning together after one link, with no accounts set up in advance.
- The pill bar and tabs exist from the start, so #7 to #10 only fill them in.

**Negative / tradeoffs**:
- The signed out invite preview widens spec 0002's "signed in" rule for `getInvitePreview`. It shows only public level fields, but anyone holding the link sees the trip's name and dates.
- Any member can rename the trip or change its dates; a careless edit affects everyone (the date question softens it).
- Online only saves until #11; a trip made on a plane has to wait.
- The trips list is not paginated; fine for a personal group app (tens of trips), revisit past a few hundred.

**Neutral**:
- Plan and Tickets show "Coming soon" until #7 and #8.
- The placeholder home's system check moves to `/dev/ui`.

## Follow-up

- [ ] Spec 0002's API table lists `getInvitePreview` as signed in only; this spec makes it public with the fields above. Update spec 0002's table to match.
- [ ] #11 (offline): queue create and edit while offline, and decide conflict rules then.
- [ ] #19 (shared itinerary) adds its own public route; add it to the guard's public list then.
