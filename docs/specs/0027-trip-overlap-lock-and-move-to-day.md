# 0027 · One trip at a time, and move an item to another day

**Status**: Decided by the owner
**Date**: 2026-12-23
**Authorized by**: Kunika, in conversation (asked for both, and said a trip may start on the day another ends)

## Decision

### 1. Overlap lock
One person cannot be on two trips at once. Two trips clash when they share a day, **except that one may end on the
day the next starts** (back from one in the morning, off on the next in the evening). Two one day trips on the same
day clash. The rule is `tripsClash` in `shared/trip-overlap.ts`, used by the server and the app.

Where it is checked (the server decides, the app only warns early):
- **Creating a trip:** against every trip you are in.
- **Changing a trip's dates (owner or editor):** against every trip of **everyone in the trip**, because the new
  dates affect all of them. When the trip in the way is yours it is named; when it is someone else's it is not named
  (it is theirs to share).
- **Joining by invite link:** the trip you join against your own trips.
- Answers `409 conflict` with the reason as the message and `fields.dates = 'clash'`.

In the app:
- The new trip calendar dims days inside another of your trips and refuses a tap that would clash, saying why.
- The Trip details sheet checks new dates before saving.
- Both work from the saved trips list, so they work offline. A trip made offline that clashes when it syncs lands in
  Didn't sync with the reason.

Trips that already overlap are left alone. The check runs only when dates change, so editing a name or places never
trips over an old overlap.

### 2. Move an item to another day
In the plan's edit mode each item has a **Move to another day** button next to Edit. It opens a sheet listing every
day of the trip and Not scheduled. The day it is on is marked. The item keeps its clock time and, for a several day
item, its length, so days that would push the end past the trip's last day are disabled. Moving to Not scheduled
clears the time (the server's existing rule). A toast offers **Undo**, which puts back the day, last day and times
(the spot within an untimed day is not kept: it returns to the end of that day). It is an ordinary item edit, so it
works offline and goes through the queue. Bookings are not items and cannot be moved this way.

## Not done
- No database level guarantee: two requests at the same moment could both pass the check. A person making two trips
  at once is rare enough to accept.
- Joining checks only the person joining; it does not recheck other members.

## Tests
`tests/trip-overlap.test.ts` (the rule, the messages) and the move cases in `tests/items.test.ts` (targets, several
day items, Not scheduled, Undo patch). The server checks need a database and were not run against the real one.
