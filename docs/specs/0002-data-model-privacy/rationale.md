# 0002. Data model and privacy levels: rationale

Decision record for [index.md](index.md). `/develop` builds from index.md and can skip this file.

## Context

> ⚠️ Premise note: the hard requirement here is not the shape of the data but that private and group fields can never reach the public share page or a non member. MongoDB has no row level security and no column permissions (the spec 0001 premise note), so if privacy were a convention people remember per route, one missed projection would leak a PNR or a phone number. Privacy has to be a property of the schema that the compiler and one projection function enforce.

Trip Album stores group trip plans online (MongoDB, shared by up to about 20 companions) and personal photos only on each device (Dexie). Every later release (offline use, reminders, checklists, budget, album, share page, PDF) reads or extends this model, and the scope requires that none of them forces a breaking change to Release 1 records, because by then real trips exist and there is no migration tooling.

Three privacy levels are a settled product decision: private (only you), group (trip companions), public (the shared itinerary). The shared itinerary must never include tickets, booking references, phone numbers, contacts, attachments, or expenses. Records are edited by several people, sometimes offline, so ordering, deletes and conflicts shape the model too.

The forces: one builder, free tier limits (Atlas M0 512 MB), small groups and small trips, India time only, one currency per trip, and a strong need for the model to be easy to reason about months later. Sign in (#5) has no spec yet; this spec assumes Better Auth string user IDs from spec 0001.

## Options considered

### Option 1: Trip aggregate plus one collection per record type, privacy fixed per field (chosen)

The trip document embeds members, day details and categories; items, bookings, attachments, contacts and later records are their own collections keyed by `tripId`. Each field's privacy level sits in a typed map beside its Zod schema.

**Pros**:
- One read loads a trip and checks membership; small settings travel with it.
- Separate collections let companions edit different items at once without overwriting each other.
- Privacy is checked by the compiler and enforced by one allowlist projection.

**Cons**:
- Concurrent edits to trip settings (members, categories) collide on one document.
- Cascades and cleanups are application code.

### Option 2: Whole trip as one document

Everything (items, bookings, contacts, expenses) embedded in the trip.

**Pros**:
- One read for the whole trip; deleting a trip is one delete; atomic by default.

**Cons**:
- Every edit rewrites a growing document, and two companions editing different items fight over it.
- Hits the 16 MB document limit risk with notes and many items, and makes per record offline sync much harder.

### Option 3: Fully normalized collections (members, days, categories too)

A `tripMembers`, `tripDays` and `categories` collection beside the rest.

**Pros**:
- No contention on the trip document; per member data has room to grow.

**Cons**:
- Every request pays an extra query for the membership check, and day records must be kept in sync with trip dates.
- More moving parts for a group of a few people.

### Option 4: User chosen visibility per record

Each record carries a `visibility` field that people set (private, group, public).

**Pros**:
- Flexible: any item could be hidden from the group.

**Cons**:
- Every query and the share builder must check it, and a wrong default exposes data. A booking reference could be marked public by a slip.

## Rationale

Option 1 matches the data's real shape: the trip is small and read on every request (so embed what is small and bounded: members up to 20, categories up to 30, day details up to 60), while items and bookings are numerous and edited independently by different people (so each gets its own documents, which also fits the per record offline mutations spec 0001 planned). Fixing privacy per field answers the premise note: a `PrivacyMap<T>` that must list every key makes an unclassified field a type error, and building the snapshot by allowlist means a forgotten field is left out, not leaked. Personal records get an `ownerId` because only packing items and to dos need to be private inside a group.

Some answers differ from what was recommended, and the spec records their costs. Money as decimal strings, not whole paise: strings read naturally in the database and JSON, but every sum needs `big.js` and MongoDB cannot add them without converting, so Release 5 totals are computed in code. No version counter: last write wins on the server set `updatedAt` is simpler, and adding an optional `version` later is a non breaking change if #11 needs stronger conflict detection. Items may span days (not only bookings): the model handles it with a nullable `endDay` on both, at the cost of two span display rules. Both are workable choices for a personal app with small groups.

Hard deletes keep every query free of "is it deleted" filters, which matters more here than undo, because a missed filter would show deleted data and the API is the only safety net. Equal splits are stored as shares because the split must stay as it was agreed even when members change later; this is the one stored derived value, and it is deliberate.
