# Verify: Design system & UI foundation · spec 0003 · updated 2026-11-30
_Steps derived from spec 0003 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

Run `pnpm dev` and open `http://localhost:5173` unless a step says otherwise.

- [ ] Open `design.md` at the repo root → it covers both references, the type scale, every color token in both themes with measured ratios, spacing and gutters, radius, motion, icon rules with all four key maps, the ten covers, and every component with variants and when to use it → AC-1
- [ ] With no saved choice (clear site data), set the device to dark, open `/` → dark; flip the device to light → the app follows live → AC-2
- [ ] Tap the header theme toggle, reload, then close and reopen the installed app → the chosen theme is kept, with no flash of the other theme on load → AC-2
- [ ] On `/dev/ui`, pick "Follow device" → the app follows the device again; `localStorage.theme` is gone → AC-2
- [ ] In dev tools, check `<meta name="theme-color">` → `#16181c` in dark, `#fbfaf7` in light; on `/welcome` it is `#16181c` even in light, and goes back when you leave → AC-2
- [ ] On `/dev/ui`, read the contrast list in both themes → every pair says pass (4.5:1 text, 3:1 outlines and ring) → AC-3
- [ ] Installed on an iPhone in the light theme → the clock and battery are readable on every screen (near black strip under the status bar) → AC-3
- [ ] `pnpm build && pnpm preview`, open `http://localhost:4173` (not the LAN address), install it, turn on airplane mode, reopen → `/welcome` shows Instrument Serif and Inter; the network tab shows no font CDN requests → AC-4
- [ ] On `/dev/ui` in both themes → every inventory component shows its variants and states (default, hover, focus, pressed, disabled, loading, error) → AC-5
- [ ] On a phone over the local network (`pnpm dev:web --host`) → every control is easy to hit with a thumb (44px), nothing is too small to tap → AC-6
- [ ] Keyboard only on `/dev/ui`: Tab through, Enter or Space activates, focus ring shows only for keyboard; open the sheet, dialog, menu, select, cover picker and icon picker → focus moves inside and stays trapped; Escape closes; focus returns to the button that opened it → AC-6
- [ ] Below 768px, "Open sheet" → a bottom sheet that closes when swiped down; at 768px and wider → a centered dialog with the same content. Type in the sheet, then resize across 768px → it stays the same form and keeps your text → AC-7
- [ ] On `/dev/ui` at 390px, 1024px and 1600px → the pill bar stays a bottom center pill above the home indicator; the active item is teal with its label; the last card scrolls fully clear of it; tapping an item slides the highlight → AC-8
- [ ] On a phone, focus an input on `/dev/ui` → the pill bar hides while the keyboard is open → AC-8
- [ ] At 390px, 1024px and 1600px → the cover grid shows 1, 3 and 4 columns, gutters grow, the hero runs edge to edge, no narrow centered column → AC-9
- [ ] On `/dev/ui` Covers → ten covers, each a soft gradient with grain and a dark bottom fade; "Unknown key" renders as dusk with no error in the console → AC-10
- [ ] On `/dev/ui` Icons → every category, booking type, contact role and nav key shows an icon; "zzz" shows the circle fallback; "Pick an icon" offers all 24 category keys → AC-11
- [ ] Signed out, open `/welcome` → full screen dusk cover with a dark tint, "Trip Album" wordmark, a thin underlined "Sign in" link top right, the headline, the uppercase line one phrase per line, a cream "Get started" pill; "Sign in" opens `/sign-in` and "Get started" opens `/sign-up` (spec 0004) → AC-12
- [ ] `pnpm build && pnpm preview`, open `/dev/ui` and `/anything` → both show "Nothing here" with Go home → AC-13
- [ ] Turn on the device's reduce motion, then open a sheet, a toast and press a button → nothing slides, scales or shimmers → AC-14
- [ ] On `/dev/ui` → the public item shows a globe; hovering, focusing or tapping it shows "Shown on the shared itinerary"; the group item shows nothing → AC-15
- [ ] On `/dev/ui` "Toast with Undo" → a centered pill just above the pill bar, swipe it away, Undo works; switch theme → toasts follow it. On home with the device offline, the account menu's "Connect to the internet to sign out." toast sits just above the safe area → AC-16

## Value sourcing

- [ ] Delete `localStorage.theme` and set it to `"garbage"` → both count as `system` → theme preference source
- [ ] With preference `system`, flip the device setting → resolved theme follows `prefers-color-scheme` → resolved theme source
- [ ] Render a `TimelineRow` with `startAt` `2026-03-04T08:35:00Z` → shows `14:05` (India time) even with the computer set to another time zone; `startAt: null` shows "Any time" → time source
- [ ] `formatDayLabel('2026-03-04')` with the computer in a far west time zone (for example `TZ=America/Los_Angeles`) → still `Wed 4 Mar` → day label source
- [ ] `Countdown` with a target 2h 15m away → `in 2h 15m`; change the device clock by an hour → it updates within 30 seconds → device clock source
- [ ] `AvatarStack` names `Asha Rao`, `Vikram` → `AR`, `VI` → initials source
- [ ] A trip with `cover: "unknown"` and a category `icon: "zzz"` → dusk and the fallback icon → cover and icon key sources
- [ ] On a page with the pill bar, a toast sits above the bar; on a page without it, just above the safe area → `--toast-offset` source

## Commands

- [ ] `pnpm build` → succeeds; `dist/sw.js` precaches exactly three font files (`inter-latin-wght-normal`, `instrument-serif-latin-400-normal`, `instrument-serif-latin-400-italic`) and no `dev.ui` chunk → AC-4, AC-13
- [ ] `pnpm typecheck` → passes (a new booking type, contact role or cover key without an entry in the icon or cover records would fail here) → AC-10, AC-11
- [ ] `pnpm lint` → no errors → AC-5
- [ ] `pnpm test` → all tests pass; existing trips with the original six cover keys still validate → AC-10

## Acceptance-criteria coverage

- AC-1 design.md · AC-2 theme steps 2 to 5 and value sourcing 1 to 2 · AC-3 contrast list and iPhone status bar · AC-4 offline install and precache command · AC-5 showcase states and lint · AC-6 touch and keyboard steps · AC-7 sheet and dialog · AC-8 pill bar steps · AC-9 widths · AC-10 covers, typecheck, tests · AC-11 icons and typecheck · AC-12 welcome · AC-13 production not found and precache · AC-14 reduced motion · AC-15 public mark · AC-16 toasts
