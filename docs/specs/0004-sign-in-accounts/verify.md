# Verify: Sign in and accounts · spec 0004 · updated 2026-11-30
_Steps derived from spec 0004 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

Run `pnpm dev` and open `http://localhost:5173` unless a step says otherwise. Delete any test accounts afterwards (dev and production share one database).

- [ ] Signed out, open `/welcome`, tap "Get started" → `/sign-up`; fill name, email and an 8 character password → you land on `/` with "Hi, <first name>" → AC-1
- [ ] On `/sign-up`, tap "Create account" with everything empty → an error under each field, focus on Name; a 7 character password → "Use at least 8 characters"; a 61 character name → "Keep your name to 60 characters" → AC-2
- [ ] Sign up again with the same email → "There's already an account with this email." and "Sign in instead"; tap it → `/sign-in` with the email filled and focus on the password, `redirect` kept → AC-3
- [ ] On `/sign-in`, a wrong password and an email with no account both say exactly "Email or password is wrong."; the right password lands on `/` → AC-4
- [ ] With no Google keys in `.env`, neither page shows "Continue with Google"; add both keys and restart → it shows; Google sign in lands on `/`; cancelling at Google returns to `/sign-in` with "Google sign in didn't finish. Try again."; Google with the email of an existing email account signs into that same account → AC-5
- [ ] Signed out, open `/?from=test` → `/welcome?redirect=%2F%3Ffrom%3Dtest`; tap "Sign in", sign in → you land on `/?from=test`. Signed in, open `/welcome`, `/sign-in` or `/sign-up` → you go to `/` → AC-6
- [ ] Open `/sign-in?redirect=%2F%2Fevil.com` (also try `https://evil.com`, `/api/auth/sign-out`), sign in → you land on `/` → AC-7
- [ ] Sign in, close the browser (or the installed app) and reopen → still signed in; in MongoDB the session's `expiresAt` is 60 days out → AC-8
- [ ] Sign in, then stop the API (Ctrl+C on `pnpm dev:api`) or go offline in dev tools, reload `/` → still signed in with your name; start the API again → nothing changes. Delete your session in MongoDB and reload → you go to `/welcome` → AC-9
- [ ] On `/`, tap your avatar → name, email, "Sign out" ("Use device theme" only after you've used the theme toggle); sign out → confirm → `/welcome`, `localStorage['auth.lastUser']` is gone. Go offline and tap "Sign out" → "Connect to the internet to sign out." and you stay signed in → AC-10
- [ ] Try a wrong password 4 times within 10 seconds → the 4th says "Too many tries. Wait a moment and try again."; restart the API and try again at once → still limited → AC-11
- [ ] On `/sign-in`, tap "Forgot password?" → the note about Google or asking the app owner; no email is sent → AC-12
- [ ] On a phone (or 390px wide), `/sign-in` and `/sign-up` show the dusk cover with the wordmark and serif title, the form below, always dark even in the light theme; Tab reaches every control with a visible ring, the eye button shows and hides the password, every control is at least 44px tall → AC-13
- [ ] Go offline on `/sign-in` → "You're offline. Connect to sign in." and the buttons are disabled; stop only the API and submit → "Can't reach the server. Check your connection and try again." and your typing stays → AC-14
- [ ] `curl -i http://localhost:5173/api/anything` → 401 `{"error":{"code":"unauthorized",...}}`; `/api/health` and `/api/config` answer without a cookie → AC-15

## Value sourcing

- [ ] Sign up with the name `"  Asha Rao  "` and an email in capitals → stored name is `Asha Rao`, stored email is lowercase → sign up values source
- [ ] Sign in from `/welcome?redirect=%2F%3Fx%3D1` → lands on `/?x=1`; with no `redirect` → `/` → landing source
- [ ] Sign up with a used email → message comes from the `USER_ALREADY_EXISTS...` code (not a generic error) → duplicate message source
- [ ] Wrong password → message comes from `INVALID_EMAIL_OR_PASSWORD` → wrong password source
- [ ] Hit the limit → message comes from the 429 status → rate limit message source
- [ ] Turn the network off and on while `/sign-in` is open → the note and disabled state follow it live → offline note source
- [ ] Stop the API, submit → "Can't reach the server" (no HTTP status) → network message source
- [ ] `/api/config` says `googleSignIn: false` with no keys and `true` with both; setting only one key stops the API with an error → Google button source
- [ ] Open `/sign-in?error=google` → the Google message shows → Google failure source
- [ ] Remembered person: with the API down, the name on home comes from `localStorage['auth.lastUser']` → guard source
- [ ] Account menu with a Google account → the Google photo; offline or email account → initials → avatar source
- [ ] Pick a theme with the toggle → "Use device theme" appears in the menu; choose it → it disappears → theme item source
- [ ] A session's `expiresAt` moves forward when you use the app a day later (not more than once a day) → session length source
- [ ] In MongoDB, `rateLimit` keys start with your address (not `no-trusted-ip`) locally and on Vercel → rate limit address source
- [ ] "Forgot password?" note matches AC-12 word for word → forgot note source

## Commands

- [ ] `pnpm typecheck` → passes → AC-1 to AC-15
- [ ] `pnpm test` → all pass, including `tests/auth.test.ts` (safe redirects, error messages, sign up checks, the session's offline fallback, the 401 guard) → AC-2, AC-4, AC-7, AC-9, AC-15
- [ ] `pnpm db:indexes` → `session.expiresAt_ttl` is in place; Better Auth's own `user_email_uidx`, `session_token_uidx`, `rateLimit_key_uidx` and the rest exist → AC-1, AC-8, AC-11
- [ ] `pnpm build` → succeeds → AC-13

## Acceptance-criteria coverage

- AC-1 manual 1, commands 3 · AC-2 manual 2, tests · AC-3 manual 3 · AC-4 manual 4, tests · AC-5 manual 5 (needs Google keys) · AC-6 manual 6 · AC-7 manual 7, tests · AC-8 manual 8 · AC-9 manual 9, tests · AC-10 manual 10 · AC-11 manual 11 · AC-12 manual 12 · AC-13 manual 13 · AC-14 manual 14 · AC-15 manual 15, tests
