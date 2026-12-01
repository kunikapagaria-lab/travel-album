# 0001. Stack and architecture: rationale

Decision record for [index.md](index.md). `/develop` builds from index.md and can skip this file.

## Context

> ⚠️ Premise note: the trip data is relational. Trips have members, days have ordered items, bookings and contacts link to days, expenses split between members. A relational database handles that with joins, foreign keys, cascading deletes, and (on Postgres platforms) row level security that blocks a non member at the database itself. MongoDB, which you chose, can model it, but every one of those guarantees moves into your own API code, where a single missed check exposes a trip. The safer framing was a relational backend platform. You picked MongoDB knowingly, so this spec builds on it and lists the guards that compensate (one shared membership check, API side cascades, Zod validation at the boundary).

Trip Album is a personal app for one builder and a handful of companions per trip. It must work in a browser and install on a phone, keep the plan in sync across a group, survive bad signal on the road, and keep photos strictly on each person's device. There is no deadline, no money to spend, and no ops team, so anything that needs babysitting is a cost.

The hard parts are not scale. They are: group data that several people edit, an app that has to open and accept edits offline, sign in that works inside an installed iPhone web app, private file attachments, and large photo files that must never be uploaded. Time handling also matters, because countdowns and the order of items depend on it.

The stack also has to stay small enough that one person can understand all of it, and free enough to run indefinitely. Choosing wrong here is expensive: the database, the sign in system, and the offline approach shape every feature that follows.

## Options considered

### Option 1: React SPA + Hono on Vercel + MongoDB Atlas + Better Auth + R2 (chosen)

A Vite React app and a Hono API deployed together on Vercel; MongoDB Atlas for data; Better Auth inside the API; R2 for files; Dexie for on device photos.

**Pros**:
- All free tiers, no auth vendor, users and data in a database you control.
- One TypeScript codebase with shared Zod schemas and a typed API client.
- Flexible documents suit loosely structured items (a booking's fields differ by type).

**Cons**:
- No database enforced relationships, cascades, or access rules; all of it lives in API code.
- Serverless functions plus MongoDB means connection reuse care and cold start delay.
- Three vendors (Vercel, MongoDB, Cloudflare) to hold accounts and keys for.

### Option 2: React SPA + Supabase (Postgres, auth, storage, functions)

The same frontend, with Supabase supplying the database, sign in, file storage, server functions and scheduled jobs.

**Pros**:
- Relational data with foreign keys and cascades; row level security blocks non members at the database.
- Sign in, storage and scheduled jobs in one platform, which also makes push reminders easy later.

**Cons**:
- Free projects pause after a week of no use, an annoyance for an app you use only around trips.
- Policies are written in SQL, a second language to learn and debug.
- More platform lock in than a plain database plus your own API.

### Option 3: React SPA + Firebase (Firestore, Firebase Auth, Storage, FCM)

**Pros**:
- Built in offline persistence and sync in the Firestore SDK; push through FCM.
- Security rules enforce access close to the data.

**Cons**:
- Document model again, with denormalising for expense splits and reports.
- Strong Google lock in; security rules are their own language.

### Option 4: Next.js full stack + MongoDB

**Pros**:
- Server rendering gives rich link previews for shared itineraries.
- API routes and app in one framework.

**Cons**:
- Offline first PWA support is more awkward than with a plain SPA.
- Server rendering adds complexity the app does not need (no SEO requirement).

## Rationale

The forces that matter most are: one builder, zero budget, offline use, private photos, and group editing. Every option meets the photo rule the same way (Dexie on the device), and all four can do group editing. They differ on who enforces access, how much runs for free, and how much there is to learn.

Option 2 was the recommended pick because the data is relational and database level access rules are the strongest guard for a shared app. You chose MongoDB instead. That works, provided you accept the cost written in the premise note: the API is the only gate. The decision keeps that cost contained with one shared membership helper, API side cascades, and Zod at every boundary, rather than spreading checks across routes. MongoDB also has a real upside here: bookings vary by type (a flight has a PNR and terminal, a hotel has check in and out), which fits documents naturally.

Given MongoDB, the rest follows from simplicity. Hono on Vercel Functions keeps the API in the same repo and deploy as the app, with a typed client and no code generation (runner up: a separate Node server on Railway, which would only pay off once push reminders need a long running scheduler). Better Auth keeps users in your own database with no vendor (runner up: Clerk, quicker to start but another account holding your users). R2 was your pick over Vercel Blob for its larger free allowance. TanStack Query with a saved cache is the lightest offline approach that fits a REST API (runner up: a local first Dexie database with custom sync, which is stronger offline but a lot more code to own). Client generated UUIDv7 IDs were chosen so records made offline never need their IDs rewritten (runner up: MongoDB ObjectIds, which would need a temporary ID swap after sync). The `generateSW` PWA strategy is the simplest now (runner up: `injectManifest`, needed once push arrives).
