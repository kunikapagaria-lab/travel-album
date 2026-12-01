# 0003. Design system and UI foundation for Trip Album

**Date**: 2026-11-30
**Status**: Accepted

## Summary

Trip Album gets a premium, minimal look taken from two reference screenshots: tall serif display words (Instrument Serif), a clean sans for everything else (Inter), deep charcoal and warm off white backgrounds, big rounded cards, pill shaped controls, and a floating pill bar at the bottom of each trip. Teal stays the brand color for actions, and cream is used only on top of cover images. Trip covers are soft gradient presets for now (real photos can replace them later under the same names), because photos never leave a person's device. This feature builds the theme tokens, fonts, light and dark switching, the base components, a dev only showcase page, the welcome screen, and `design.md`, so every later screen is assembled from the same parts.

## Rationale

Reasoning, the premise notes, and the options compared: see [rationale.md](rationale.md).

## Requirements

**User stories**:
- As a traveller, I want the app to look calm and premium and be easy to read on a moving bus in sunlight, so that I can find my next ticket or time at a glance.
- As a traveller, I want the app to follow my phone's light or dark setting, and to flip it with one tap when I want to, so that it is comfortable day and night.
- As a person invited to a trip, I want the first screen I see to feel like a travel product, not a form, so that I trust it and sign in.
- As the builder (you, and `/develop`), I want one documented set of tokens and components, so that every feature screen looks the same without design decisions being made again.

**Acceptance criteria** (the contract, each one checkable on its own):
- **AC-1**: `design.md` exists at the repo root and documents: the two reference images (`docs/design-refs/`) and what to take from each; the type scale; every color token in both themes with its contrast ratio; spacing, gutters and layout rules; radius; motion; icon rules and the full icon key maps; the cover presets; and every base component with its variants and when to use it.
- **AC-2**: On a first visit (no saved choice) the app follows the device's light or dark setting and switches live when the device setting changes. Tapping the header theme toggle flips light or dark and remembers the choice on this device across reloads and app restarts. Calling `setThemePreference('system')` returns to following the device. The page never shows a flash of the wrong theme on load, and the browser `theme-color` matches the active theme's background.
- **AC-3**: Every text and background token pair used for text has a contrast ratio of at least 4.5:1 in both themes (at least 3:1 for display text 24px and larger, for icons, for control borders, and for the focus ring). Body text is at least 16px, and no text anywhere is smaller than 12px.
- **AC-4**: Inter and Instrument Serif are self hosted, are precached by the service worker, and render correctly in the installed app with no network. The app makes no request to any font CDN.
- **AC-5**: Every base component in the inventory (see *Component inventory*) exists in `src/components/` and is shown on `/dev/ui` with all its variants and states (default, hover, focus, pressed, disabled, loading, error where relevant) in both themes.
- **AC-6**: Every interactive component works by touch and by keyboard: each touch target is at least 44 by 44px; each control is reachable with Tab in a sensible order, shows a visible focus ring only for keyboard focus, and activates with Enter or Space; Escape closes any sheet, dialog, or menu; focus stays trapped inside an open overlay and returns to the control that opened it when it closes.
- **AC-7**: `ResponsiveSheet` opens as a bottom sheet (swipe down to close) below 768px wide and as a centered dialog at 768px and wider, with the same props and content in both forms.
- **AC-8**: Inside a trip, a floating pill bar shows Today, Plan, Tickets and More. The active item is clearly marked and shows its label. The bar sits above the iPhone home indicator (safe area), stays bottom center on every screen width, and no page content or last list item is ever hidden behind it.
- **AC-9**: On wide screens the layout fills the whole window (no narrow centered phone column): page gutters grow with width, card grids add columns, hero covers run edge to edge, and the same components and pill bar are used as on the phone.
- **AC-10**: `COVER_PRESETS` in `shared/schema/trip.ts` holds exactly ten keys: `sunrise`, `ocean`, `forest`, `mountain`, `desert`, `city`, `snow`, `lagoon`, `dusk`, `countryside`. Each renders as a soft mesh gradient with a light grain and a dark bottom fade, so white or cream text placed on its lower half meets AC-3. An unknown or missing key renders the `dusk` gradient instead of failing. Trips saved with any of the original six keys stay valid.
- **AC-11**: Every default item category (`activity`, `meal`, `stay`, `transfer`), every booking type, and every contact role maps to a Lucide icon through one registry. A custom category `IconPicker` offers every `CATEGORY_ICONS` key. An unknown icon key renders a neutral fallback icon instead of failing.
- **AC-12**: `/welcome` shows the signed out welcome screen: a full screen `dusk` cover, the "Trip Album" wordmark, the headline "Plan together. Travel light. Keep the story.", the small uppercase line "PLAN WITH YOUR GROUP · USE IT ON THE ROAD · KEEP YOUR ALBUM", and a cream pill "Sign in" button. Until sign in (#5) exists, the button shows a toast saying sign in is coming soon.
- **AC-13**: `/dev/ui` is reachable only when running locally (`pnpm dev`). In a production build it shows the app's not found page (`NotFound`, built here), which is also shown for any unknown path.
- **AC-14**: When the device asks for reduced motion, sheets, toasts, the pill bar highlight, press effects and skeleton shimmer do not slide, scale or shimmer (they appear and disappear instantly or with a plain fade of 100ms or less).
- **AC-15**: Anything whose privacy level is `public` (or `public_if_costs`) can show the public mark: a small globe icon with the accessible label "Shown on the shared itinerary" and a tooltip saying the same. Private and group items show no mark.
- **AC-16**: Toasts appear bottom center just above the pill bar (or above the safe area where there is no bar), can be swiped away, can carry one action such as Undo, and follow the active theme.

## Decision

**Chosen option**: Option 1: shadcn/ui, restyled with our own tokens to match the references.

Build the design system on the shadcn/ui components already chosen in spec 0001: replace the placeholder tokens with a full dark first token set, self host Inter and Instrument Serif, restyle the components to the pill and 24px card shapes, and add a small set of app pieces (pill bar, hero, cover, timeline row, ticket card, and so on) on top. Document all of it in `design.md`.

## Feature design

### Visual direction (from the references)

| Take from | What to take | Where it applies |
|---|---|---|
| `docs/design-refs/front-page-welcome.png` | Full bleed image hero with a dark fade, an italic serif wordmark top left, a large serif headline in two lines, a small uppercase sans line with wide letter spacing, and a cream pill button with an arrow glyph | `/welcome`, the trip hero header (#6), the shared itinerary header (#19) |
| `docs/design-refs/inner-pages.png` | Charcoal background with a faint top to bottom gradient, a large serif display word for the page subject, a bold sans title, a floating pill bar at the bottom, white cards with large radius holding a rounded image, small pill chips (price, rating), pill action buttons, thin line icons | Every signed in screen |

Do not copy: the reference's thin, small grey labels. AC-3 sets the readability floor.

### Tokens

Tokens live as CSS variables in `src/index.css` (shadcn naming, OKLCH values), mapped into Tailwind with `@theme inline`. The values below are the starting point. `/develop` tunes the lightness values only as far as needed to pass AC-3, then records the final values and measured ratios in `design.md`.

**Color, dark theme (designed first)**

| Token | Value | Use |
|---|---|---|
| `--background` | `oklch(0.21 0.008 260)` (about `#1a1c20`) | Page. A fixed, full viewport layer fades it to `oklch(0.17 0.008 260)` at the bottom (no `background-attachment: fixed`, which breaks on iOS) |
| `--foreground` | `oklch(0.97 0.004 260)` | Main text |
| `--card` | `oklch(0.26 0.008 260)` | Cards, list groups |
| `--card-foreground` | `oklch(0.97 0.004 260)` | Text on cards |
| `--popover` | `oklch(0.28 0.008 260)` | Sheets, dialogs, menus, toasts |
| `--muted` | `oklch(0.30 0.008 260)` | Chips, skeletons, icon circles |
| `--muted-foreground` | `oklch(0.74 0.01 260)` | Secondary text (must pass 4.5:1 on `--card` and `--popover`) |
| `--border` | `oklch(1 0 0 / 10%)` | Hairlines between rows and cards. Decorative only (never the only way to see a control's edge), so no 3:1 requirement |
| `--input` | `oklch(0.52 0.01 260)` (opaque) | Input, select and checkbox outlines; must pass 3:1 against `--card` and `--background` |
| `--primary` | `oklch(0.74 0.11 182)` (light teal) | Primary buttons, links, active nav item |
| `--primary-foreground` | `oklch(0.20 0.03 190)` | Text on primary |
| `--ring` | `oklch(0.74 0.11 182)` | Focus ring |
| `--cream` | `oklch(0.93 0.035 80)` | Buttons and chips on covers only |
| `--cream-foreground` | `oklch(0.22 0.02 60)` | Text on cream |
| `--destructive` | `oklch(0.70 0.17 25)` | Delete actions, error text |
| `--success` / `--success-foreground` | tinted container `oklch(0.32 0.05 150)` / text `oklch(0.85 0.10 150)` | "Done", "Available" style chips |
| `--warning` / `--warning-foreground` | tinted container `oklch(0.34 0.05 80)` / text `oklch(0.88 0.11 85)` | "Leave soon", overdue |

**Color, light theme (translated from dark)**

| Token | Value |
|---|---|
| `--background` | `oklch(0.985 0.004 80)` (about `#faf8f5`, warm off white; no gradient layer) |
| `--foreground` | `oklch(0.21 0.01 260)` |
| `--card` / `--card-foreground` | `oklch(1 0 0)` / `oklch(0.21 0.01 260)` (cards lift with a very soft shadow, `0 1px 2px` plus `0 8px 24px` at 4% to 6% black) |
| `--popover` | `oklch(1 0 0)` |
| `--muted` / `--muted-foreground` | `oklch(0.955 0.005 80)` / `oklch(0.47 0.01 260)` |
| `--border` / `--input` | `oklch(0.21 0.01 260 / 9%)` (decorative) / `oklch(0.62 0.01 260)` (opaque, must pass 3:1) |
| `--primary` / `--primary-foreground` | `oklch(0.51 0.09 186)` (the current `#0f766e` teal) / `oklch(0.99 0 0)` |
| `--ring` | `oklch(0.51 0.09 186)` |
| `--cream` / `--cream-foreground` | same as dark (cream only ever sits on a cover, which is always dark) |
| `--destructive` | `oklch(0.55 0.20 27)` |
| `--success` / `--success-foreground` | `oklch(0.95 0.04 150)` / `oklch(0.40 0.09 150)` |
| `--warning` / `--warning-foreground` | `oklch(0.96 0.05 85)` / `oklch(0.45 0.10 70)` |

Contrast is always measured on the final, composited colors: any token with transparency is first blended over the surface it sits on, then measured (`culori`'s `wcagContrast` ignores alpha, so measuring the raw token would be wrong). Any token a control's edge depends on is opaque.

Color rules: teal is for actions and the current location only; color never carries meaning alone (status chips always have text or an icon); covers and photos supply the rest of the color.

**Typography**

Fonts are loaded from npm packages (Fontsource), imported once in `src/main.tsx`, `font-display: swap`. Import the latin only files, never the package index (which pulls in every alphabet): `@fontsource/instrument-serif/latin-400.css` and `@fontsource/instrument-serif/latin-400-italic.css`, plus Inter's latin only variable file from `@fontsource-variable/inter` (check the installed package for the exact name, such as `wght-latin.css`). If Inter has no latin only file, import its `wght.css` and add a Workbox `globIgnores` rule so only the latin `woff2` is precached. The remaining `woff2` files are matched by the Workbox `globPatterns`, so they are precached (AC-4). Check `dist/` after a build: only latin font files should be there or in the precache list.

| Family token | Package | Use |
|---|---|---|
| `--font-display` | `@fontsource/instrument-serif` (400 regular and 400 italic) | Display styles only, never below 24px |
| `--font-sans` | `@fontsource-variable/inter` | Everything else |

Fallback stacks: display `'Instrument Serif', ui-serif, Georgia, serif`; sans `'Inter Variable', ui-sans-serif, system-ui, sans-serif`.

| Style (Tailwind utility) | Family | Size / line height (phone → wide) | Weight, details | Use |
|---|---|---|---|---|
| `text-display-xl` | display | 48/1.0 → 80/1.0 (`clamp`) | 400, tracking -0.01em, italic allowed for one word | Welcome headline, trip hero name |
| `text-display` | display | 36/1.05 → 56/1.05 | 400 | Page subject word ("Day 3", "Tickets") |
| `text-display-sm` | display | 28/1.1 | 400 | Empty state titles, section openers |
| `text-title` | sans | 24/1.2 → 28/1.2 | 700, tracking -0.02em | Screen titles |
| `text-heading` | sans | 18/1.35 | 600 | Card titles, sheet titles |
| `text-body` | sans | 16/1.5 | 400 | All body text and inputs (16px also stops iPhone zooming into inputs) |
| `text-body-sm` | sans | 14/1.45 | 400 to 500 | Meta lines only (place under a title, "added by"), never for text you must read to act |
| `text-label` | sans | 12/1.2 | 500, uppercase, tracking 0.08em | Section labels, small caps lines, chip text |
| `text-data` | sans | 20/1.2 | 600, `tabular-nums`, slashed zero | Times, seat, gate, amounts |
| `text-data-xl` | sans | 32/1.1 | 600, `tabular-nums`, slashed zero, tracking 0.04em | Booking reference (PNR), the countdown |

**Spacing and layout**

- Base unit 4px (Tailwind default scale). Common steps: 8, 12, 16, 24, 32, 48.
- Page gutter: 16px below 640px, 24px from 640px, 40px from 1024px, 56px from 1440px. Content spans the full window between the gutters at every width (your choice; see Consequences).
- Card padding 16px (phone) and 20px (from 640px). Gap between cards 12px (phone) and 16px (wide). Gap between page sections 32px.
- Card grids use `grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]`, so they go from one column to as many as fit.
- Bottom clearance: any page with the pill bar has bottom padding of `calc(56px + 16px + 24px + env(safe-area-inset-bottom))`.
- Top: headers pad by `env(safe-area-inset-top)`, since the status bar is translucent in the installed app.
- Breakpoints: Tailwind defaults (`sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536). `md` is the sheet to dialog switch.

**Radius**

Set every radius explicitly in `@theme inline` (do not keep the shadcn template's `calc(var(--radius) ± n)` lines, where `rounded-lg` means `--radius`): `--radius-sm: 0.75rem`, `--radius-md: 1rem`, `--radius-lg: 1.25rem`, `--radius-xl: 1.5rem`. Keep `--radius: 1.5rem` in `:root` for any shadcn code that reads it directly. After adding each shadcn component, check its classes and use the role names below.

| Token | Value | Use |
|---|---|---|
| `rounded-xl` (`--radius-xl`) | 24px | Cards, sheets (top corners), dialogs, hero cards |
| `rounded-lg` | 20px | Images and covers inside cards |
| `rounded-md` | 16px | Menus, toasts container, tooltips |
| `rounded-sm` | 12px | Skeleton blocks, small tiles |
| `rounded-full` | pill | Buttons, inputs, selects, chips, the pill bar, icon buttons, avatars |

Textarea is the one control that is not a pill: it uses `rounded-md` (16px).

**Motion**

| Token | Value | Use |
|---|---|---|
| `--duration-fast` | 150ms | Press feedback, hover, chip toggle |
| `--duration-base` | 200ms | Toasts, menus, pill bar highlight moving |
| `--duration-slow` | 250ms | Sheets and dialogs |
| `--ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Everything entering |

Buttons scale to 0.97 while pressed. Everything above is turned off under `prefers-reduced-motion: reduce` (AC-14). vaul animates its drawer itself, so a general rule is not enough: add an explicit reduced motion override on vaul's own elements (`[data-vaul-drawer]` and its overlay: `transition: none; animation: none`), and confirm on a phone that the sheet no longer slides. Add `tw-animate-css` (the animation helper current shadcn uses) if the shadcn init does not add it.

**Elevation**: dark theme separates layers by lightness (`--background` < `--card` < `--popover`), with no shadows except under the pill bar. Light theme uses the soft card shadow above and a stronger one (`0 12px 32px` at 12%) for the pill bar, sheets and dialogs.

**Focus**: `focus-visible` only: a 2px `--ring` outline with a 2px offset. On covers the ring is cream.

### Theme switching

- Preference values: `'system' | 'light' | 'dark'`, stored under the local storage key `theme` (per device; every read and write wrapped in try and catch, and a missing or broken value means `'system'`).
- Resolved theme: the preference, or the device setting (`prefers-color-scheme`) when the preference is `'system'`. It sets the `dark` class on `<html>` and `color-scheme`.
- The inline script already in `index.html` is extended to read the saved preference before first paint (no flash), and to listen for device changes only while the preference is `'system'`.
- `src/lib/theme.ts` exports `useTheme()` returning `{ preference, resolved, setThemePreference, toggle }`. `toggle()` sets the opposite of the current resolved theme as an explicit preference.
- `ThemeToggle` is an icon button in the page header: a moon in light, a sun in dark, `aria-label` "Switch to dark theme" or "Switch to light theme". It does not offer "follow device"; that item goes into the profile menu built with sign in (#5), and `/dev/ui` offers all three now.
- `<meta name="theme-color">` is updated by the same code to the active `--background` hex (dark `#1a1c20`, light `#faf8f5`, exact hex recorded in `design.md`).
- While `/welcome` is open, `theme-color` is forced to the dark value (the welcome screen is always dark), and restored to the active theme on leaving.
- `bg-background` is set on `html` and `body` (not only the root `div`), so overscroll bounce and the safe areas show the theme background.
- `index.html`: `apple-mobile-web-app-status-bar-style` becomes `black-translucent` so covers run under the status bar. iOS then always draws white status bar text, and reads this setting only at launch. So in the light theme, `AppShell` paints a fixed strip of height `env(safe-area-inset-top)` in `--foreground` (near black) at the top of the screen, which keeps the clock and battery readable. Screens with a cover header don't need it, since the cover is dark. The strip has zero height wherever there is no safe area (desktop, Android browsers).
- PWA manifest (`vite.config.ts`): `theme_color` and `background_color` become `#1a1c20` (dark first splash screen; a manifest cannot follow the theme).

### Cover presets

- `shared/schema/trip.ts`: `COVER_PRESETS` becomes the ten keys in AC-10 (append the four new keys; the original six stay). The `cover` Zod enum follows automatically. No data migration: every stored value stays valid.
- `src/lib/covers.ts` exports `COVER_STYLES: Record<CoverPreset, CoverStyle>`, typed as a full record so adding a key without a style is a type error. `CoverStyle` holds a base color and two or three blob colors with positions. A `coverStyle(key: string)` helper returns `dusk` for an unknown key.
- `Cover` component renders, stacked: the base color, the blobs as large blurred `radial-gradient` layers, a grain layer (an inline SVG `feTurbulence` noise as a data URI, about 6% to 8% opacity, `mix-blend-mode: overlay`), and a bottom fade from transparent to `oklch(0.12 0.01 260 / 75%)` over the lower 60%. Pure CSS, no image files.
- Each preset's palette (starting point; tune by eye on `/dev/ui`):

| Key | Base and blobs (mood) |
|---|---|
| `sunrise` | peach, coral, soft gold |
| `ocean` | deep blue, teal, foam white |
| `forest` | pine, moss, mist grey |
| `mountain` | slate blue, stone, snow |
| `desert` | sand, terracotta, dusty rose |
| `city` | charcoal, amber lights, steel blue |
| `snow` | ice blue, white, pale lilac |
| `lagoon` | turquoise, aqua, sand |
| `dusk` | indigo, plum, warm orange (the default and fallback) |
| `countryside` | sage, wheat, sky |

- Later swap to photos: the same keys can point at bundled WebP files in `public/covers/` by changing only `covers.ts`. Out of scope here.
- A `CoverPicker` (a grid of small `Cover` tiles inside a `ResponsiveSheet`, radio group semantics, the selected tile ringed) is built here for #6 to use.
- An `IconPicker` (the same pattern: a grid of every `CATEGORY_ICONS` key as 48px icon circles inside a `ResponsiveSheet`, radio group semantics, the selected one ringed in teal, each with its key as an accessible label) is built here for custom categories (#7).

### Icons

- `lucide-react`, default stroke width 1.5, sizes 20px (in controls) and 24px (nav, empty states). Decorative icons get `aria-hidden`; icon only buttons get an `aria-label`.
- `src/lib/icons.ts` is the one registry. Data stores our own short keys, never Lucide component names, so the icon library can change without touching data. Each map is a full `Record` over its enum, so a new booking type or role without an icon is a type error.

| Map | Key → Lucide icon |
|---|---|
| `CATEGORY_ICONS` (pickable list for categories) | `activity` → `Compass`, `meal` → `UtensilsCrossed`, `stay` → `BedDouble`, `transfer` → `Route`, `sightseeing` → `Camera`, `landmark` → `Landmark`, `museum` → `Building2`, `beach` → `TreePalm`, `hike` → `Mountain`, `nature` → `Trees`, `walk` → `Footprints`, `coffee` → `Coffee`, `drinks` → `Wine`, `shopping` → `ShoppingBag`, `show` → `Drama`, `music` → `Music`, `spa` → `Sparkles`, `sport` → `Bike`, `boat` → `Ship`, `temple` → `Flower2`, `kids` → `Baby`, `rest` → `Sofa`, `photo` → `Aperture`, `other` → `Tag` |
| `BOOKING_ICONS` (over `BOOKING_TYPES`) | `flight` → `Plane`, `train` → `TrainFront`, `bus` → `Bus`, `hotel` → `Hotel`, `car_rental` → `Car`, `event` → `Ticket`, `other` → `FileText` |
| `CONTACT_ICONS` (over `contactRole`) | `driver` → `CarTaxiFront`, `hotel` → `Hotel`, `guide` → `Flag`, `emergency` → `Siren`, `other` → `User` |
| `NAV_ICONS` | Today → `Sun`, Plan → `CalendarDays`, Tickets → `Ticket`, More → `Ellipsis` |
| Fallback | `Circle` (any unknown key) |

- `/develop` confirms each name exists in the installed `lucide-react` version (Lucide renames icons now and then) and picks the nearest match if one is missing, updating `design.md`.
- `DEFAULT_CATEGORIES` in `shared/schema/trip.ts` keeps its keys (`activity`, `meal`, `stay`, `transfer`); only the placeholder comment changes, since they now resolve through the registry.
- Category icons render monochrome: the icon in `--foreground` inside a 40px `--muted` circle. No color coding.

### Component inventory

shadcn components are added with the shadcn CLI (`components.json` with `"iconLibrary": "lucide"`, CSS variables on, aliases `@/components/ui` and `@/lib/utils` matching the existing `cn` helper), then restyled to the tokens above. App pieces live in `src/components/`.

| Group | Component | Base | Variants and notes |
|---|---|---|---|
| Core controls | `Button` | shadcn | `primary` (teal), `secondary` (`--muted`), `ghost`, `outline`, `cream` (on covers only), `destructive`; sizes `md` (44px tall) and `lg` (52px); `icon` (44px circle); `loading` state with spinner and `aria-busy` |
| | `Input`, `Textarea` | shadcn | 48px pill inputs at 16px text; error state with `aria-invalid` and a message below |
| | `Field` | shadcn `field` (or a small wrapper if absent) | Label, hint, error; wires `aria-describedby`; works with React Hook Form |
| | `Select` | shadcn (Radix) | Pill trigger, menu in `--popover` |
| | `DateField`, `TimeField` | native `<input type="date">` and `type="time"` styled as pills | Values are `YYYY-MM-DD` and `HH:mm` strings (matching spec 0002's day format); the native pickers are the best on phones and work offline |
| | `Switch`, `Checkbox` | shadcn | 44px hit area around the visual control |
| | `Chip` | shadcn `badge` restyled | `neutral`, `selected` (toggleable, `aria-pressed`), `success`, `warning`, `cream`; text uses `text-label` |
| Containers | `Card` | shadcn | 24px radius; `interactive` variant (whole card is one link, press scale) |
| | `CoverCard` | app | `Cover` inside a card with title in `text-display-sm` and a meta line on the bottom fade; used for trip cards |
| | `Cover` | app | See *Cover presets* |
| | `ListRow` | app | Leading icon circle, title, meta line, trailing slot (chevron, chip, switch); 56px minimum height; rows inside a card are divided by `--border` hairlines |
| | `SectionHeader` | app | `text-label` title plus an optional action button |
| | `PageHeader` | app | Back button (left, when a parent exists), title (`text-title`), action slot (right), `ThemeToggle` always last; `transparent` variant sits on a cover with cream controls |
| | `Hero` | app | Full bleed `Cover`, top bar slot, wordmark, `text-display-xl` headline, `text-label` line, action slot; minimum height 100dvh (welcome) or 44vh (trip header) |
| | `PillNav` | app | See *App shell* |
| | `AppShell` | app | Page wrapper applying gutters, safe areas, the dark gradient layer, and bottom clearance when `PillNav` is shown |
| Overlays and feedback | `ResponsiveSheet` | shadcn `drawer` (vaul) below `md`, shadcn `dialog` from `md` | Props: `open`, `onOpenChange`, `title`, `description`, `children`, `footer`. Sheet has a grab handle and 24px top corners; dialog is centered, max width 560px. The form (sheet or dialog) is chosen when it opens and kept while it stays open, even if the window crosses 768px, so typed input is never lost |
| | `ConfirmDialog` | shadcn `alert-dialog` | Title, body, confirm (can be `destructive`), cancel; focus starts on cancel for destructive actions |
| | `Toaster` and `toast()` | shadcn `sonner` | Bottom center, rounded pill toasts at most 420px wide and centered on every screen (override Sonner's full width toasts below 600px), optional single action, follows the theme. Offset: `AppShell` sets a CSS variable `--toast-offset` on `<html>` (`calc(56px + 16px + 12px + env(safe-area-inset-bottom))` while `PillNav` is shown, else `calc(16px + env(safe-area-inset-bottom))`), and the root `Toaster` passes `var(--toast-offset)` as both its `offset` and `mobileOffset` bottom value |
| | `DropdownMenu` | shadcn | For overflow actions on cards and rows |
| | `Tooltip` | shadcn | Desktop hover and keyboard focus; on touch, info that matters must also be reachable by tap (for example the public mark opens a tooltip on tap) |
| | `Skeleton` | shadcn | Shimmer, turned off under reduced motion |
| | `EmptyState` | app | Icon in a 56px `--muted` circle, `text-display-sm` title, one line of text, optional action |
| | `NotFound` | app | The root route's `notFoundComponent` (set in `src/routes/__root.tsx`): an `EmptyState` with the `Compass` icon, title "Nothing here", the line "This page does not exist or has moved.", and a "Go home" button to `/` |
| | `ErrorState` | app | Same layout, `AlertCircle` icon, message, Retry button |
| Travel pieces | `TimelineRow` | app | Time column (`text-data`, or "Any time"), category icon circle, title, place and meta line, optional public mark, `done` state (muted text plus a check); a vertical hairline joins rows |
| | `TicketCard` | app | Booking type icon, route line (from → to, or venue), `text-data-xl` booking reference with a copy button (copies and toasts "Copied"; if `navigator.clipboard` is missing or the copy fails, it selects the reference text and toasts "Copy not available, text selected"), a labelled grid of `text-data` fields (seat, gate, terminal, coach and so on, passed in as label and value pairs), date and time, attachment button slot |
| | `Countdown` | app | Target moment prop; shows "in 2h 15m", "in 3 days", "now", or "started 20m ago"; updates every 30 seconds; `aria-live="polite"` announces only when the minute text changes |
| | `AvatarStack` | shadcn `avatar` | Initials only (no profile photos exist), neutral circles, up to 4 shown plus "+N" |
| | `PublicMark` | app | `Globe` icon 16px in `--muted-foreground`, label "Shown on the shared itinerary" (AC-15) |
| | `CoverPicker` | app | See *Cover presets* |
| | `ThemeToggle` | app | See *Theme switching* |

Every travel piece takes plain props (strings, ISO moments, keys) and fetches nothing, so feature specs wire them to real data.

### App shell and navigation

- `PillNav` floats bottom center: 56px tall, `rounded-full`, `--popover` at 80% opacity with `backdrop-blur`, 16px above `env(safe-area-inset-bottom)`, never wider than its items (it does not stretch on wide screens).
- Items: Today, Plan, Tickets, More, rendered as TanStack Router `Link`s passed in as props (`{ to, params, label, icon }[]`). The active item becomes a teal filled pill showing its icon and label; inactive items show the icon only, with the label as `aria-label` and a tooltip. Uses `aria-current="page"`. The highlight slides between items (`--duration-base`; instant under reduced motion).
- Trip routes (`/trips/$tripId/today`, `/plan`, `/tickets`, `/more`) are created by the trip features (#6, #7, #8, #10). This feature builds the component and shows it on `/dev/ui`. Whether Today is shown before the trip is live is decided in #10.
- Signed in home (the trip list) has no pill bar; it uses `PageHeader` and a `CoverCard` grid.
- The pill bar hides while the on screen keyboard is open on phones (detected with `visualViewport` height shrinking by more than 150px), so it never covers an input.

### Welcome screen

- Route `/welcome` (`src/routes/welcome.tsx`). Always styled as dark over the cover, whatever the theme.
- Layout from the reference: wordmark "Trip Album" top left in `font-display` italic 24px; `ThemeToggle` top right (cream variant); headline in `text-display-xl` in two lines ("Plan together. Travel light." then "Keep the story." with "story" in italic); the `text-label` line; then a `cream` `lg` Button "Sign in" with a `CornerDownRight` icon, like the reference's arrow glyph.
- Until #5, the button calls `toast('Sign in is coming soon')`. #5 replaces that handler and decides where signed out people are redirected.

### Showcase page

- Route `src/routes/dev.ui.tsx` at `/dev/ui`, with `beforeLoad: () => { if (!import.meta.env.DEV) throw notFound() }`. With `autoCodeSplitting` its component code sits in its own chunk that production never requests.
- Sections: theme preference control (System, Light, Dark), type scale, color tokens with live contrast ratio labels, radius, every component and state from the inventory, all ten covers, all icon maps, a `PillNav` demo, an empty and an error state, a toast trigger, and a sheet and dialog trigger.
- It is the place to run the AC-6 touch and keyboard check, including on a phone over the local network (`vite --host`). Plain HTTP on the network is not a secure context, so clipboard copy (it falls back as described) and the service worker do not work there. Test offline and install (AC-4) on `pnpm build && pnpm preview` at `localhost`, or on the deployed app, never over the LAN address.

### Formatting helpers

Display values used by the travel pieces, added to `shared/time.ts` using `Intl.DateTimeFormat` with `timeZone: 'Asia/Kolkata'` (India time, per spec 0001), with no new dependency:
- `formatTimeIst(iso)` → `"14:05"` (`en-GB`, `hour: '2-digit'`, `minute: '2-digit'`, `hourCycle: 'h23'`).
- `formatDayLabel(day)` → `"Tue 4 Mar"` (`en-GB`, `weekday: 'short'`, `day: 'numeric'`, `month: 'short'`). The `YYYY-MM-DD` string is parsed as `${day}T12:00:00Z` (noon UTC) and formatted in `Asia/Kolkata`, so the date never shifts by a day.
- `formatRelative(targetIso, now)` → the `Countdown` strings, with `diff = target − now`, always rounded down to whole units:

| Condition | Text |
|---|---|
| \|diff\| < 1 minute | `now` |
| 1 minute ≤ diff < 60 minutes | `in 45m` |
| 1 hour ≤ diff < 24 hours | `in 2h 15m` (minutes left out when 0: `in 2h`) |
| diff ≥ 24 hours | `in 3 days` (`in 1 day` for one) |
| −60 minutes < diff ≤ −1 minute | `started 20m ago` |
| −24 hours < diff ≤ −60 minutes | `started 2h ago` |
| diff ≤ −24 hours | `started 3 days ago` (`1 day` for one) |

**Data model sketch**: no new collections or fields. One schema change: `COVER_PRESETS` in `shared/schema/trip.ts` grows from six to ten keys (append only, so existing documents stay valid). Theme preference is device local (`localStorage` key `theme`), never sent to the server.

**State transitions**: theme preference `system ⇄ light ⇄ dark`: `toggle()` moves from whatever is resolved to the opposite explicit value; `setThemePreference('system')` returns to following the device; a missing or unreadable stored value counts as `system`.

**API surface**: none. This feature adds no endpoints. The only server visible change is the wider `cover` enum, which the existing trip routes and the public itinerary projection already validate through the shared schema.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Apply theme on load | Preference | `localStorage['theme']`, else `'system'` |
| Apply theme on load | Resolved light or dark | Preference, or `matchMedia('(prefers-color-scheme: dark)')` when `'system'` |
| Apply theme | `theme-color` value | Fixed hex per theme recorded in `design.md` (matching `--background`) |
| Render a cover | Gradient layers | `trip.cover` key (spec 0002) → `COVER_STYLES` in `src/lib/covers.ts`; unknown → `dusk` |
| Render a category icon | Icon | `trips.categories[].icon` (spec 0002) → `CATEGORY_ICONS`; unknown → `Circle` |
| Render a booking or contact icon | Icon | `booking.type` / `contact.role` (spec 0002) → `BOOKING_ICONS` / `CONTACT_ICONS` |
| `TimelineRow` time | `"14:05"` or "Any time" | `startAt` prop → `formatTimeIst`; null → "Any time" |
| `TimelineRow` done state | Done or not | `done` prop; the caller computes it with `isItemDone` in `shared/time.ts` (spec 0002) |
| `Countdown` text | "in 2h 15m" and so on | `target` ISO prop and the device clock (`Date.now()`), via `formatRelative` in India time |
| `TicketCard` fields | Reference, seat, gate and so on | Props passed by #8 from the booking record (`seat`, `gate`, terminals and others in `shared/schema/booking.ts`) |
| `AvatarStack` initials | Two letters | `name` prop (the user's name from Better Auth, wired in #5 and #6); first letters of the first two words, else the first two letters |
| `PublicMark` shown or not | Visible or hidden | The field's privacy level, read by the caller with `levelAt` from `shared/privacy.ts` and the record's privacy map (spec 0002); shown for `public` and `public_if_costs` |
| Welcome copy | Wordmark, headline, line, button | Fixed strings in this spec (AC-12) |
| Showcase contrast labels | Ratio per token pair | Computed in the page from the live CSS variable values (`getComputedStyle`), with any transparent color first blended over its surface, then measured with `culori` (`wcagContrast`), a dev dependency |
| `IconPicker` options | Icon keys | `Object.keys(CATEGORY_ICONS)` in `src/lib/icons.ts`; the chosen key is saved as `categories[].icon` by #7 |
| Toast offset | Bottom distance | `--toast-offset` CSS variable set by `AppShell` (depends on whether `PillNav` is shown) |

**Key invariants**:
- Components use tokens only: no raw hex, `oklch()`, or Tailwind palette colors (`bg-teal-600` and similar) in `src/components/` or routes. Covers are the one exception, and their colors live only in `src/lib/covers.ts`.
- No text below 12px; body and input text never below 16px; `text-body-sm` (14px) is for meta lines only.
- Every interactive element has at least a 44 by 44px hit area and a visible `focus-visible` ring.
- Every icon only button has an `aria-label`; every decorative icon has `aria-hidden`.
- `COVER_STYLES`, `BOOKING_ICONS` and `CONTACT_ICONS` are full `Record`s over their key lists, so a missing entry fails the type check.
- `COVER_PRESETS` only grows (append only). Removing or renaming a key needs a data migration and a new spec.
- Cream is used only on covers.
- The theme preference never leaves the device.
- No component fetches data; feature routes pass data in.

**Security model**: no new data, endpoints or permissions. Theme preference is device local and harmless. The public mark is a display hint only; what is actually public is decided by the privacy maps and the public projection in spec 0002, never by this component. `/dev/ui` is blocked in production builds.

**Configuration required**: none. New packages (no secrets): `lucide-react`, `sonner`, `vaul`, the Radix packages pulled in by the shadcn CLI, `tw-animate-css` if not added by init, `@fontsource-variable/inter`, `@fontsource/instrument-serif`, and `culori` (dev dependency).

**Critical test scenarios**:
- Happy path: on a phone in dark mode, open `/dev/ui`, tap the theme toggle, reload, and the light theme is kept with no flash; set System and flip the phone's setting, and the app follows. Verifies **AC-2**.
- Happy path: install the app from the deployed site (or `pnpm preview` on localhost, not the LAN address), turn on airplane mode, reopen, and `/welcome` shows Instrument Serif and Inter; the precache list holds only latin font files. Verifies **AC-4**, **AC-12**.
- Light theme, installed on iPhone: the status bar clock and battery are readable on every screen. Verifies **AC-3**.
- Keyboard: with only Tab, Enter, Space and Escape, open the sheet, fill an input, close it, and focus returns to the trigger; repeat for the dialog, menu, select and pill bar. Verifies **AC-6**, **AC-7**.
- Failure case: a trip whose `cover` is `"unknown"` and a category whose `icon` is `"zzz"` render the `dusk` cover and the fallback icon without errors. Verifies **AC-10**, **AC-11**.
- Contrast: every token pair label on `/dev/ui` reads at least 4.5:1 (3:1 for large text, icons and borders) in both themes. Verifies **AC-3**.
- Reduced motion: with the device's reduce motion on, opening a sheet and a toast shows no slide. Verifies **AC-14**.
- Permission: a production build (`pnpm build && pnpm preview`) shows not found at `/dev/ui`. Verifies **AC-13**.
- Layout: at 390px, 1024px and 1600px wide, the `CoverCard` grid shows 1, 3 and 4 columns (as many 18rem columns as fit), the pill bar stays a centered pill, and the last card scrolls clear of it. Verifies **AC-8**, **AC-9**.

## Build plan

Skateboard: the first slice is the thinnest usable whole (real tokens, fonts, theme switching, one real control and the showcase page), so the look can be judged on a phone right away. Each later slice grows it without reworking earlier ones.

**Milestone 1: Tokens, fonts and theme**
1. Replace the placeholder tokens in `src/index.css` with the full dark and light token sets, the `@theme inline` mapping (colors including `cream`, `success`, `warning`, `popover`, `input`; radius; font families; the type scale utilities; motion tokens), the dark gradient layer, the `focus-visible` ring and the reduced motion rules. Satisfies **AC-3**, **AC-14**.
2. Install and import `@fontsource-variable/inter` and `@fontsource/instrument-serif` (regular and italic, latin) in `src/main.tsx`; confirm the `woff2` files are precached. Satisfies **AC-4**.
3. Build `src/lib/theme.ts` (`useTheme`), extend the inline script in `index.html` (saved preference, no flash, device listener), update `theme-color` at runtime (forced dark on `/welcome`), set `black-translucent` with the light theme status bar strip, put `bg-background` on `html` and `body`, and set the manifest colors in `vite.config.ts`. Satisfies **AC-2**, **AC-3**.
4. Run the shadcn init (`components.json`), add `button`, restyle it to the variants in the inventory, build `ThemeToggle`, and create `/dev/ui` (production blocked) showing the theme control, type scale, color tokens with contrast labels, and buttons. Satisfies **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-13**.

**Milestone 2: Core controls, containers and overlays**
5. Add and restyle `input`, `textarea`, `field`, `select`, `switch`, `checkbox`, `badge` (as `Chip`), `card`, the native `DateField` and `TimeField`, `ListRow`, `SectionHeader`, `PageHeader` and `AppShell` (gutters, safe areas, full width layout); show all states on `/dev/ui`. Satisfies **AC-5**, **AC-6**, **AC-9**.
6. Add `drawer`, `dialog`, `alert-dialog`, `dropdown-menu`, `tooltip`, `skeleton`, `sonner`; build `ResponsiveSheet` (form kept while open, vaul reduced motion override), `ConfirmDialog`, `Toaster` (the `--toast-offset` variable, 420px max width), `EmptyState`, `ErrorState`, `NotFound` (as the root `notFoundComponent`), `PublicMark`; show all on `/dev/ui`. Satisfies **AC-5**, **AC-6**, **AC-7**, **AC-13**, **AC-14**, **AC-15**, **AC-16**.

**Milestone 3: Covers, icons and the shell**
7. Extend `COVER_PRESETS` to ten keys; build `src/lib/covers.ts`, `Cover`, `CoverCard` and `CoverPicker`; show all ten on `/dev/ui`; update the `tests/fixtures.ts` cover only if a test needs a new key. Satisfies **AC-10**.
8. Build `src/lib/icons.ts` with the four maps and the fallback, confirm every Lucide name against the installed version, build `IconPicker`, update the `DEFAULT_CATEGORIES` comment, and show the maps and the picker on `/dev/ui`. Satisfies **AC-11**.
9. Build `PillNav` (active pill, sliding highlight, keyboard hiding, safe area) and the bottom clearance in `AppShell`; demo it on `/dev/ui` at phone and wide widths. Satisfies **AC-8**, **AC-9**.

**Milestone 4: Travel pieces, welcome screen and design.md**
10. Add `formatTimeIst`, `formatDayLabel` and `formatRelative` to `shared/time.ts`; build `TimelineRow`, `TicketCard` (copy with toast), `Countdown` and `AvatarStack`; show them on `/dev/ui` with sample props. Satisfies **AC-5**, **AC-6**.
11. Build `Hero` and the `/welcome` route with the copy and the placeholder sign in toast. Satisfies **AC-12**.
12. Write `design.md` at the repo root covering everything in AC-1, with the final token values and the measured contrast ratios from `/dev/ui`; then do the touch and keyboard pass on a phone and a laptop. Satisfies **AC-1**, **AC-3**, **AC-6**.

## Consequences

**Positive**:
- Every later feature assembles screens from finished parts and documented tokens, so no screen invents its own look.
- Dark first with a careful light translation matches the references while staying readable outdoors (AC-3).
- Gradient covers cost no image weight, work offline, and are public safe for the shared itinerary, because nothing personal is in them.
- Our own icon and cover keys decouple stored data from Lucide and from the future photo swap.
- Self hosted fonts mean the installed app looks the same offline, and no font CDN learns who uses the app.

**Negative / tradeoffs**:
- Full width everything (your choice) means long notes, forms outside sheets, and the day timeline get very long lines on a laptop or big monitor, which is harder to read. If that bothers you later, cap text blocks at about 720px with one token; the components do not need to change.
- Gradients are flatter than the photo heroes in the references. The look depends on tuning ten palettes well by eye.
- The pill bar shows labels only for the active item. Icons alone are a little less discoverable on first use.
- The manifest splash is always dark, so a light theme person sees a dark splash for a moment on launch.
- Restyled shadcn components drift from upstream. Re-running the shadcn CLI to update one overwrites our styling, so updates must be merged by hand.
- About 100 to 150 KB of fonts are added to the precache (two families, latin only).
- Instrument Serif has a single weight. Display text cannot be made bolder, only bigger or italic.
- The native date and time pickers look different on iPhone, Android and desktop, and cannot be styled inside.

**Neutral**:
- The PWA icons and the teal brand stay as they are; nothing needs regenerating.
- A small schema change (four new cover keys) touches `shared/`, but no stored data.
- The `/dev/ui` route stays in the codebase as the living reference for components.

## Follow-up

- [ ] Sign in (#5): add "Use device theme" to the profile menu (calls `setThemePreference('system')`), replace the welcome button handler, and decide the signed out redirect to `/welcome`.
- [ ] Trips and companions (#6): use `CoverCard` for the trip list, `CoverPicker` for create and edit, `Hero` for the trip header, and `AvatarStack` for members.
- [ ] Day by day itinerary (#7): use `TimelineRow` for days and `IconPicker` when adding a custom category.
- [ ] Today view (#10): decide whether the Today tab shows before a trip is live.
- [ ] Shareable itinerary (#19): reuse `Hero` and `Cover` for the public page header.
- [ ] Later: swap gradient covers for bundled WebP photos under the same keys (only `src/lib/covers.ts` changes).
- [ ] Coding standards (#2, `/audit`): record in root `AGENTS.md` that `design.md` is the UI source of truth, the "tokens only" rule, and the `Declined:` entry for Agent Skills and MCP servers for Lucide, Sonner, vaul and Fontsource (declined on 2026-11-30, together with the shadcn skill and MCP already declined in spec 0001).
- [ ] No `AGENTS.md` exists yet. This spec read the stack from spec 0001 and the code; run `/audit` before Release 1 work so later specs have it.
