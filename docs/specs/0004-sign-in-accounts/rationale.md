# 0004. Sign in and accounts: rationale

## Context

Trip Album is a private app for small groups of friends. Trips must belong to real people, so companions can be invited (#6) and each person's private records stay theirs (spec 0002). Spec 0001 already chose Better Auth inside the Hono API, with email and password plus Google, cookie sessions, and users stored in MongoDB. What was left open is how sign up and sign in behave: the screens, the rules, where people land, how long they stay signed in, and what happens offline.

The app is installed on phones and is meant to be used mid trip, often with poor or no signal. A sign in system that signs people out every week, or that treats "no internet" as "not signed in", would make the app useless exactly when it matters. At the same time there is no email service, so there is no reset password email and no email verification.

The API runs as Vercel functions, which start cold and keep no memory between requests. Anything that counts (like sign in attempts) must live in the database to mean anything. The app also has a service worker that serves the app shell offline; it must never cache or intercept `/api`, or the Google redirect breaks inside the installed app.

## Options considered

### Option 1: Better Auth cookie sessions, a router guard, and a remembered person on the device (chosen)

Better Auth handles accounts, passwords, Google and sessions. The app reads the session through one TanStack Query, which falls back to a small remembered profile (`auth.lastUser`) only when the network fails. One pathless layout route guards every signed in page.

**Pros**:
- Uses what spec 0001 chose, with no new service.
- Offline keeps working for the known person; only the server can sign someone out.
- One guard, so later pages cannot forget to check.

**Cons**:
- The remembered profile can be stale while offline (a session ended elsewhere still shows the cached view).
- Sign out needs the internet.

### Option 2: Same, but no offline fallback

Treat a failed session read as signed out.

**Pros**:
- Simplest; what you see always matches the server.

**Cons**:
- Opening the app on a plane shows the welcome screen, which breaks the offline trip helper (#10 and later).

### Option 3: Tokens kept in the browser (bearer tokens in localStorage)

Use Better Auth's bearer plugin and keep the token in browser storage.

**Pros**:
- Offline checks could read the token's expiry directly.

**Cons**:
- Any script injection can steal the token; `HttpOnly` cookies cannot be read by scripts.
- Goes against spec 0001's cookie session decision.

## Rationale

Option 1 is the only one that serves the core use: a group using the app mid trip with no signal. The remembered profile is safe because it carries no secret and the server never trusts it; it only decides what the app shows while it cannot ask the server. Every real data request still sends the cookie and gets checked.

The choices inside it follow the same reasoning. Sixty day sessions, renewed at most daily, mean a person who opens the app every few weeks never gets signed out between or during trips. Password length of 8 with no symbol rules follows modern guidance that length beats composition rules, and keeps phone typing easy. Google account linking is safe without email verification because Google confirms the email. Rate limit counts live in MongoDB, because memory counters reset on every Vercel cold start and would barely limit anything. Sign up reveals that an email is taken, on purpose: for a private friends app a clear "sign in instead" helps far more than hiding who has an account.

Two pages (`/sign-up` and `/sign-in`) keep each form short and give the welcome screen's two buttons a clear target each. The pages are always dark with the dusk cover across the top, so moving from welcome into sign up feels like one flow.

## Premise notes

- The topic began as "the sign up page", but a sign up page cannot work without the session, guard and sign out around it. This spec covers the whole feature #5, so the page is built once against a complete design.
