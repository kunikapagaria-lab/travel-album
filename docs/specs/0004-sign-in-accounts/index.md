# 0004. Sign in and accounts with Better Auth

**Date**: 2026-11-30
**Status**: Accepted

## Summary

People create an account with their name, email and a password (8 or more characters), or with Google when it is set up, and then stay signed in on their phone for 60 days, renewed each time they use the app. Signed out visitors are sent to the welcome screen, and after signing in they land back on the page they first opened. When the phone has no internet, the app trusts the last person who was signed in, so it keeps working on a plane. Sign out lives in a small account menu on the home screen, and clears cached trip data but never the on device photos.

## Rationale

Reasoning, the options compared, and the premise notes: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a new traveller, I want to make an account in under a minute on my phone, so that I can start a trip and invite my friends.
- As a returning traveller, I want to stay signed in for weeks, so that the app just opens when I need it mid trip.
- As a traveller with no signal, I want the app to still know it is me, so that my plan is there on the plane.
- As someone sharing a phone, I want to sign out and leave nothing of my trips behind for the next person.

**Acceptance criteria**:
- **AC-1**: On `/sign-up`, entering a name, an email and a password of 8 to 128 characters creates the account, signs the person in, and lands them on the `redirect` target (AC-7), else `/`.
- **AC-2**: The sign up form checks before sending: name is required and 1 to 60 characters after trimming, the email must look like an email, the password must be 8 to 128 characters. Each problem shows under its field, and focus moves to the first field with a problem.
- **AC-3**: Signing up with an email that already has an account shows "There's already an account with this email." with a "Sign in instead" link to `/sign-in` that keeps the typed email and the `redirect` target.
- **AC-4**: On `/sign-in`, a correct email and password signs the person in and lands them on the `redirect` target, else `/`. A wrong email or a wrong password both show exactly "Email or password is wrong." and never say which.
- **AC-5**: "Continue with Google" shows on both pages only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set on the server. Google sign in lands on the `redirect` target, else `/`. If an account with the same email exists, Google joins it (one account, both ways work). If Google sign in fails or is cancelled, the person returns to `/sign-in` with "Google sign in didn't finish. Try again."
- **AC-6**: A signed out person opening any app page other than `/welcome`, `/sign-in`, `/sign-up` (and `/dev/ui` in dev) is sent to `/welcome?redirect=<the page they opened>`. The welcome screen's "Sign in" link goes to `/sign-in` and "Get started" goes to `/sign-up`, both keeping `redirect`. A signed in person opening `/welcome`, `/sign-in` or `/sign-up` goes to the `redirect` target, else `/`.
- **AC-7**: `redirect` is used only when it is a path on this site: it starts with a single `/`, does not start with `//` or `/api`, and has no `\`. Anything else is ignored and `/` is used.
- **AC-8**: A session lasts 60 days and is renewed to a fresh 60 days at most once a day when the app is used. Closing the app, closing the browser or restarting the phone keeps the person signed in.
- **AC-9**: Opening the app with no internet keeps the last signed in person signed in (name and photo from the device) and shows the app normally. The app signs a person out only when the server answers that there is no session. With no remembered person and no internet, the app shows `/welcome`.
- **AC-10**: On `/`, the account button (avatar, top right) opens an account menu showing the person's name and email, "Use device theme" (when a theme is chosen by hand), and "Sign out". Sign out asks to confirm, ends the session on the server, clears the cached online data and the remembered person, keeps on device photos, and lands on `/welcome`. With no internet, sign out shows "Connect to the internet to sign out." and nothing changes.
- **AC-11**: More than 3 sign in or sign up attempts within 10 seconds from the same address get "Too many tries. Wait a moment and try again." The counts are stored in MongoDB, so they hold across server restarts and Vercel cold starts.
- **AC-12**: "Forgot password?" on `/sign-in` shows the note: "There's no reset email yet. If your email is a Gmail address, use Continue with Google. Otherwise, ask the app owner to reset your password." No email is sent.
- **AC-13**: `/sign-in` and `/sign-up` are always dark, like `/welcome`: a dusk cover across the top with the "Trip Album" wordmark (a link to `/welcome`) and a serif title ("Create your account" and "Welcome back"), then the form on the dark page below. Every field has a visible label and the right `autocomplete` (`name`, `email`, `new-password`, `current-password`), the password has a show or hide button, every control is at least 44px tall, and the whole flow works by keyboard alone.
- **AC-14**: With no internet, the submit buttons and Google are disabled and the page says "You're offline. Connect to sign in." A request that fails to reach the server shows "Can't reach the server. Check your connection and try again." and keeps what was typed.
- **AC-15**: Every API route except `/api/health`, `/api/config` and `/api/auth/*` gets the signed in user from the session cookie; without a valid session it answers `401 unauthorized` in the standard error shape.

## Decision

**Chosen option**: Option 1: Better Auth cookie sessions, a router level guard, and a remembered person on the device for offline.

Better Auth runs inside the Hono API with the MongoDB adapter and database rate limiting; the app reads the session through one `session` query that falls back to the remembered person when offline, and a pathless `_app` layout route sends signed out people to `/welcome`.

## Feature design

**Data model sketch**:

All collections are created and managed by Better Auth through its MongoDB adapter. Spec 0002 already fixed `user` as name, email, image only; nothing is added.

| Collection | Key fields | Rules |
|---|---|---|
| `user` | `_id`, `name` (1..60, trimmed), `email` (lowercased), `emailVerified` (bool), `image` (Google photo URL or null), `createdAt`, `updatedAt` | `email` unique |
| `session` | `_id`, `token`, `userId` → `user`, `expiresAt`, `ipAddress`, `userAgent`, timestamps | `token` unique; `userId` indexed; TTL index on `expiresAt` so expired sessions vanish |
| `account` | `_id`, `userId` → `user`, `providerId` (`credential` or `google`), `accountId`, `password` (hash, credential only), Google tokens | `userId` indexed; one `user` has 1..2 accounts (email, Google) |
| `verification` | `_id`, `identifier`, `value`, `expiresAt` | used by the Google sign in flow; `identifier` indexed |
| `rateLimit` | `_id`, `key`, `count`, `lastRequest` | `key` unique |

Relationships: `user` 1:N `session`, `user` 1:N `account`.

**User IDs**: keep the adapter's default `_id` shape. The app always uses the session's `user.id` string everywhere (spec 0002 stores user IDs as strings). The one place that reads the `user` collection by ID (`memberProfiles` in `server/membership.ts`) goes through a helper `userIdFilter(ids)` in `server/collections.ts` that matches the shape the adapter actually writes (ObjectId from hex when it is an ObjectId). The first build task confirms the shape with a test and fixes `AuthUser._id`'s type.

**On the device** (`localStorage`, never secret): `auth.lastUser` = `{ id, name, email, image }`, written after every successful session read, removed on sign out or when the server says there is no session.

**State transitions** (a person on this device):

`signed out` → (sign up, sign in, Google) → `signed in` → (sign out, or server says no session) → `signed out`.
`signed in` + no internet → `signed in (offline, remembered)` → (back online, session read succeeds) → `signed in`, or (server says no session) → `signed out`.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/auth/sign-up/email` (Better Auth) | POST | `name`, `email`, `password` | `user`, session cookie | public, rate limited | 422 `USER_ALREADY_EXISTS`, 400 password too short or long, 429 |
| `/api/auth/sign-in/email` (Better Auth) | POST | `email`, `password` | `user`, session cookie | public, rate limited | 401 `INVALID_EMAIL_OR_PASSWORD`, 429 |
| `/api/auth/sign-in/social` (Better Auth) | POST | `provider: 'google'`, `callbackURL`, `errorCallbackURL` | Google redirect URL | public | 404 when Google is not set up |
| `/api/auth/callback/google` (Better Auth) | GET | Google's code and state | session cookie, redirect to `callbackURL` | public | redirect to `errorCallbackURL` |
| `/api/auth/get-session` (Better Auth) | GET | session cookie | `{ user, session }` or `null` | public | none |
| `/api/auth/sign-out` (Better Auth) | POST | session cookie | clears cookie | signed in | none |
| `/api/config` | GET | none | `{ googleSignIn: boolean }` | public | none |
| any other `/api/*` route | any | session cookie | route data | `requireUser` | 401 `unauthorized` |

The Hono app mounts Better Auth with `app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))` under `/api` (spec 0001). A `session` middleware puts `user` (or null) on the Hono context for every route; `requireUser` answers 401.

**Client pieces**:
- `src/lib/auth-client.ts`: `createAuthClient({ basePath: '/api/auth' })` from `better-auth/react`.
- `src/lib/session.ts`: `sessionQuery` (TanStack Query, key `['session']`) whose fetch returns `{ user, offline: false }` on success, `{ user: null }` when the server says no session, and on a network failure returns `{ user: lastUser, offline: true }` if a remembered person exists, else `{ user: null, offline: true }`. Also `safeRedirect(value)` (AC-7) and `rememberUser` / `forgetUser`.
- Router: `createRouter` gets `context: { queryClient }`. A pathless layout route `src/routes/_app.tsx` holds every signed in page (today `/`, later trips); its `beforeLoad` runs `queryClient.ensureQueryData(sessionQuery)` and throws `redirect({ to: '/welcome', search: { redirect: location.href } })` when there is no user. `/welcome`, `/sign-in` and `/sign-up` share a `beforeLoad` helper that sends signed in people to `safeRedirect(search.redirect)`.
- Pages: `src/routes/sign-up.tsx`, `src/routes/sign-in.tsx`, with a shared `AuthLayout` (cover top, form below, wrapped in the `dark` class so it is always dark, plus `useForceDarkChrome`), `PasswordField` (show or hide), and `GoogleButton` (reads `/api/config`).
- `src/components/account-menu.tsx`: avatar button, `DropdownMenu` content (name, email, "Use device theme", "Sign out"), `ConfirmDialog` for sign out.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Sign up | name, email, password | form inputs (trimmed name; email lowercased by Better Auth) |
| Sign up / sign in | where to land | `redirect` search param through `safeRedirect`, else `/` |
| Sign up error | "already an account" | Better Auth error code `USER_ALREADY_EXISTS` |
| Sign in error | "Email or password is wrong." | Better Auth error code `INVALID_EMAIL_OR_PASSWORD` |
| Any auth form | "Too many tries" | HTTP 429 from Better Auth's rate limiter |
| Any auth form | offline note, disabled submit | `navigator.onLine` plus `online` and `offline` events |
| Any auth form | "Can't reach the server" | fetch network error (no HTTP status) |
| Google button | shown or hidden | `GET /api/config` `googleSignIn` = both Google env vars set |
| Google failure | message on `/sign-in` | `?error=google` set by `errorCallbackURL` |
| Guard | signed in or not | `sessionQuery` (server session, else `auth.lastUser` when offline) |
| Account menu | name, email, avatar image | `sessionQuery` user (`image` from Google, else initials via `initials()` from spec 0003) |
| Account menu | show "Use device theme" | `useTheme().preference !== 'system'` (spec 0003) |
| Session length | 60 days, renewed daily | Better Auth `session.expiresIn` 60 days, `updateAge` 1 day |
| Rate limit | 3 per 10 seconds on sign in and sign up, 100 per minute elsewhere | Better Auth `rateLimit` with `storage: 'database'` and `customRules` |
| Rate limit | "same address" | Better Auth's client IP from the `x-forwarded-for` header Vercel sets |
| Forgot password note | the help text | fixed string in AC-12 |

**Key invariants**:
- One `user` per email. Google with the same email links to that user, never a second one.
- The app never stores a password, token or session ID itself. The session cookie is `HttpOnly`, `Secure` (in production), `SameSite=Lax`, set by Better Auth (spec 0001).
- `auth.lastUser` only ever widens what the app shows offline. It is never sent to the server and never proves anything; the server always checks the cookie.
- Sign out never touches Dexie photos or albums (spec 0002 keys them by `userId`).
- `redirect` never leaves the site (AC-7).

**Security model**:
- Public: `/welcome`, `/sign-in`, `/sign-up`, `/api/health`, `/api/config`, `/api/auth/*`. Everything else needs a session.
- Passwords are hashed by Better Auth (scrypt). Length 8 to 128, no symbol rules.
- Sign in errors never reveal whether an email has an account. Sign up does reveal it (AC-3), on purpose: this is a private group app, and the clear message beats the tiny privacy gain.
- Account linking trusts only Google, because Google confirms the email.
- Rate limiting is on in every environment, stored in MongoDB.
- `trustedOrigins` is `BETTER_AUTH_URL` only.
- No regulated data beyond name and email. No audit log for now (Follow-up).

**Configuration required**:
- `BETTER_AUTH_SECRET`: at least 32 random characters, signs sessions. Generate once (`openssl rand -base64 32`). Different value in production.
- `BETTER_AUTH_URL`: the browser facing origin, `http://localhost:5173` locally (the Vite origin, not the API port), the production URL on Vercel.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: optional, both or neither. From Google Cloud Console, an OAuth client of type "Web application" with redirect URIs `http://localhost:5173/api/auth/callback/google` and `<production URL>/api/auth/callback/google`.
- All four are added to `server/env.ts` (the Google pair optional, and an error if only one is set) and to `.env.example`.

**Critical test scenarios**:
- Happy path: sign up, land on `/`, reload, still signed in, sign out, land on `/welcome`, sign in again. Verifies **AC-1**, **AC-4**, **AC-8**, **AC-10**
- Redirect: open `/` signed out, arrive at `/welcome?redirect=%2F`, sign in, land on `/`. `safeRedirect` rejects `//evil.com`, `https://evil.com`, `/api/x`, `/\evil`. Verifies **AC-6**, **AC-7**
- Failure: a wrong password and an unknown email give the same message; the fourth try within 10 seconds gets "Too many tries", and still does after restarting the API. Verifies **AC-4**, **AC-11**
- Offline: sign in, stop the API (or go offline in dev tools), reload `/`, still signed in; a 401 from the server signs out. Verifies **AC-9**
- Auth: a request to a guarded API route with no cookie gets 401. Verifies **AC-15**

## Build plan

The project builds Skateboard style: the thinnest whole that works first (email accounts, guard, sign out), then Google and the offline fallback on top.

1. Install `better-auth`. Add the four env vars to `server/env.ts` and `.env.example`. Create `server/auth.ts` (MongoDB adapter on the existing client, email and password with lengths 8 to 128 and auto sign in, session 60 days with daily renewal and `cookieCache`, rate limiting on with `storage: 'database'` and the 3 per 10 seconds rules, Google only when configured, account linking trusting Google, `trustedOrigins`). Mount it in `server/app.ts`, add `GET /api/config`. Satisfies **AC-1**, **AC-5**, **AC-8**, **AC-11**
2. Add the `session` middleware and `requireUser` in `server/session.ts`, and apply it to every route except the public ones. Satisfies **AC-15**
3. Add Better Auth's indexes to `server/indexes.ts` (unique `user.email`, unique `session.token`, `session.userId`, TTL on `session.expiresAt`, `account.userId`, `verification.identifier`, unique `rateLimit.key`). Confirm the `user._id` shape with a test, set `AuthUser._id`'s type, add `userIdFilter`, and use it in `memberProfiles`. Satisfies **AC-1**, **AC-11**
4. Client: `auth-client.ts`, `session.ts` (`sessionQuery`, `safeRedirect`, remember and forget), router context with `queryClient`, the `_app` layout guard, and move `/` under it. Add the signed in redirect to `/welcome`, `/sign-in`, `/sign-up`. Satisfies **AC-6**, **AC-7**
5. Build `AuthLayout`, `PasswordField` and `/sign-up` with checks, error messages and the offline state. Wire welcome's "Get started". Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-13**, **AC-14**
6. Build `/sign-in` with "Forgot password?" and the error messages. Wire welcome's "Sign in" link. Satisfies **AC-4**, **AC-11**, **AC-12**, **AC-13**, **AC-14**
7. Build `AccountMenu` on `/` with sign out (confirm, server sign out, `queryClient.clear()`, forget the person, go to `/welcome`, offline message). Satisfies **AC-10**
8. Add the offline fallback to `sessionQuery` (remembered person on network failure, sign out only on a server "no session"). Satisfies **AC-9**
9. Add `GoogleButton` (reads `/api/config`), the error callback message on `/sign-in`, and the Google setup steps in `.env.example`. Satisfies **AC-5**
10. Tests: `safeRedirect`, the error code to message mapping, `sessionQuery`'s three outcomes, the name and password checks, and an API test that a guarded route gives 401 without a cookie. Satisfies **AC-2**, **AC-4**, **AC-7**, **AC-9**, **AC-15**
11. Update `design.md` with the auth layout and the account menu. Update spec 0003's AC-12 note about the welcome buttons (welcome now has "Sign in" and "Get started"). Satisfies **AC-13**

## Consequences

**Positive**:
- Accounts and sessions live in your own MongoDB, with no auth vendor and no new service.
- The app keeps working offline for a known person, which the live trip helper needs.
- One guard route protects every signed in page, so later features cannot forget the check.

**Negative / tradeoffs**:
- No password reset email. A person who forgets their password needs Google or a manual reset in the database.
- No email verification, so anyone can sign up with an email they do not own. Google linking is still safe, because Google confirms the email it links.
- Offline, a person whose session was ended elsewhere still sees their cached view until the phone is back online.
- Sign out needs the internet, because the session cookie can only be cleared by the server.
- Database rate limiting adds a small write to every auth request.

**Neutral**:
- New collections `user`, `session`, `account`, `verification`, `rateLimit`, plus their indexes through `pnpm db:indexes` (dev and prod share one database, so it asks before running).
- Spec 0003's welcome copy (AC-12) gets an update for the two buttons.

## Follow-up

- [ ] Test Google sign in inside the installed app on an iPhone (spec 0001 follow-up). If it comes back signed out, hide "Continue with Google" when running as an installed app on iOS and note it.
- [ ] Consider a password reset email once there is an email service.
- [ ] Consider an audit log of sign ins if the group grows beyond friends.
- [ ] Better Auth conventions are not yet written in an `AGENTS.md` (there is no root `AGENTS.md` yet). The auth conventions belong in `server/AGENTS.md` once `/audit` sets the files up.
