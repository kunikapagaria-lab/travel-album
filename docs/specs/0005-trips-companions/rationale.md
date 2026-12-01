# 0005. Trips and companions: rationale

## Context

Trips are the centre of Trip Album: every later feature (itinerary, tickets, contacts, today view, album) hangs off a trip and its members. Spec 0002 already fixed the trip document, the member roles, the limits (20 members, 60 days), and the membership functions (join, remove, leave, hand over, delete cascade, reschedule). Spec 0004 added accounts and the guard. What remained open was the product surface: what home shows, how a trip is made and opened, who may change what, and how a friend gets from a shared link to being a member.

The people using it are small groups of friends planning on phones. Inviting has to work for someone who has never seen the app, inside a chat app's in app browser, in a few taps. At the same time a trip holds private plans, so the link must not reveal more than it needs to, and an owner must be able to cut off a link that went too far.

Later features fill in the trip's content. The trip page therefore needs a stable frame now (header, tabs, a place for settings) so #7 to #10 do not each reinvent navigation.

## Options considered

### Option 1: REST routes over the membership module, public invite preview, file routes (chosen)

Small REST routes per action, each calling the existing `membership.ts` functions, with one public read only invite endpoint and TanStack file routes for home, the trip page and `/join/$token`.

**Pros**:
- Reuses tested membership logic; the routes stay thin.
- Each owner only action is its own route, easy to check and test.
- The invite works for brand new people.

**Cons**:
- More routes than a single "update trip" endpoint.
- The public preview is a small widening of spec 0002.

### Option 2: One generic trip update endpoint

A single `PATCH /trips/:id` that also takes member changes and token resets.

**Pros**:
- Fewer routes.

**Cons**:
- Mixes member editable fields with owner only actions in one place; permission bugs hide in branches.
- Harder to keep membership changes as the single conditional updates spec 0002 requires.

### Option 3: Invite only after sign in

The link sends signed out people to `/welcome`, and the preview exists only after signing in.

**Pros**:
- Nothing about the trip is visible without an account.

**Cons**:
- A friend asked to sign up for an unknown app, with no sign of which trip, often gives up.

## Rationale

Option 1 keeps every membership rule in the module spec 0002 built and tested, and gives each risky action its own route and its own server check, so a hidden button is never the only protection. The signed out preview is the main product choice: it shows only fields spec 0002 already classifies as public (name, dates, cover) plus a count, so it reveals nothing the shared itinerary would not, and it makes the link work for new people, which is the whole point of inviting.

Any member editing details matches how the plan itself is edited (anyone in the group), while the actions that remove people or data stay with the owner. Sending only changed fields avoids a conflict dialog for the common case of two people fixing different things, without new version fields. The shift or keep question appears only when items would actually move, so most date fixes stay one tap.

Type to confirm on delete is used because a delete removes the trip for every member, not just the person tapping, and there is no undo.
