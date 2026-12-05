---
name: Trip Album
source: image
references:
  - docs/design-refs/front-page-welcome.png
  - docs/design-refs/inner-pages.png
spec: docs/specs/0003-design-system-ui-foundation/index.md
tokens: src/index.css
showcase: /dev/ui (local only)
---

# Trip Album design system

This is the visual source of truth for every screen. If you are building UI, read this first, then open `/dev/ui` (run `pnpm dev`) to see every token and component live in both themes.

**Character:** calm, premium, minimal travel product. Tall serif display words, a clean sans for everything else, deep charcoal (dark) or warm off white (light), big rounded cards, pill shaped controls, and a floating pill bar. Covers and trip content bring the color; the interface itself stays quiet.

**Where things live:**

| What | Where |
|---|---|
| Token values (colors, radius, motion, type scale, gutters) | `src/index.css` (the single source; values below are copied for reference) |
| Theme switching | `src/lib/theme.ts` plus the inline script in `index.html` |
| Cover palettes | `src/lib/covers.ts` (the only file allowed raw colors) |
| Icon registry | `src/lib/icons.ts` |
| Base controls (shadcn, restyled) | `src/components/ui/` |
| App pieces | `src/components/` |
| Display formatting (times, days, countdowns) | `shared/time.ts` |

## Build mandate

These rules hold on every screen. Breaking one means the screen is not done.

1. **Tokens only.** No raw hex, `oklch()`, `black`/`white`, or Tailwind palette colors (`bg-teal-600`) in `src/components/` or `src/routes/`. Use the token utilities (`bg-card`, `text-muted-foreground`, `bg-scrim/60`). Covers are the one exception, and their colors live only in `src/lib/covers.ts`.
2. **Readable on a moving bus.** Body and input text is 16px. Nothing is smaller than 12px. `text-body-sm` (14px) is for meta lines only, never for text you must read to act.
3. **Touch and keyboard.** Every interactive element has at least a 44 by 44px hit area and a visible `focus-visible` ring. Every icon only button has an `aria-label`; every decorative icon has `aria-hidden`.
4. **Color never carries meaning alone.** Status chips always have text; the active nav item shows its label.
5. **Teal is for actions and "you are here" only.** Cream only on covers.
6. **Components fetch nothing.** Routes load data and pass plain props in.
7. **Full width.** Content runs edge to edge between growing gutters (no narrow phone column on a laptop). Card grids add columns as the window grows.
8. **Every screen has its states:** loading (`Skeleton`), empty (`EmptyState`), error (`ErrorState`).

## The two references

| Reference | Take | Where it applies |
|---|---|---|
| `docs/design-refs/front-page-welcome.png`, `opening-screen-faraway.png` | Full bleed image hero with a dark fade; italic serif wordmark top left; big serif headline in two lines; small uppercase sans line with wide letter spacing; cream pill button with an arrow glyph | The opening screen (`/`), the trip hero header (#6), the shared itinerary header (#19) |
| `docs/design-refs/inner-pages.png` | Charcoal background with a faint top to bottom gradient; a big serif display word for the page subject; a bold sans title; floating pill bar at the bottom; cards with large radius holding a rounded image; small pill chips; pill action buttons; thin line icons | Every signed in screen |

Spec 0008 adds `trips-carousel-journey.png` (tall photo cards in a sideways row, take the feel only) and `destination-wheel.png` (the semicircle of place names, the huge serif destination name, the photo stack).

**Do not copy** the reference's thin, small grey labels. The readability floor above wins.

## Type

Two self hosted families (Fontsource, latin only, precached for offline):

- **Display:** Instrument Serif 400, regular and italic. Never below 24px. It has one weight: make it bigger or italic, never bolder.
- **Sans:** Inter Variable. Everything else.

Each style is one utility that sets family, size, line height and weight together.

| Utility | Family | Size / line height (phone to wide) | Weight, details | Use |
|---|---|---|---|---|
| `text-display-xl` | serif | 48 to 80px / 1.0 | 400, tracking -0.01em, italic for one word | Welcome headline, trip hero name |
| `text-display` | serif | 36 to 56px / 1.05 | 400 | Page subject word ("Day 3", "Tickets") |
| `text-display-sm` | serif | 28px / 1.1 | 400 | Empty state titles, cover card titles |
| `text-title` | sans | 24 to 28px / 1.2 | 700, tracking -0.02em | Screen titles (the h1) |
| `text-heading` | sans | 18px / 1.35 | 600 | Card titles, sheet titles |
| `text-body` | sans | 16px / 1.5 | 400 | All body text and inputs |
| `text-body-sm` | sans | 14px / 1.45 | 400 to 500 | Meta lines only |
| `text-label` | sans | 12px / 1.2 | 500, uppercase, tracking 0.08em | Section labels, chip text |
| `text-data` | sans | 20px / 1.2 | 600, tabular numbers, slashed zero | Times, seat, gate, amounts |
| `text-data-xl` | sans | 32px / 1.1 | 600, tabular, slashed zero, tracking 0.04em | Booking reference, the countdown |

`cn()` in `src/lib/utils.ts` knows these names, so `cn('text-title', 'text-foreground')` keeps both.

## Color

Dark is designed first; light is translated from it. Values are OKLCH in `src/index.css`.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--background` | `oklch(0.21 0.008 260)` fading to `oklch(0.17 0.008 260)` at the bottom | `oklch(0.985 0.004 80)` (no fade) | Page |
| `--foreground` | `oklch(0.97 0.004 260)` | `oklch(0.21 0.01 260)` | Main text |
| `--card` | `oklch(0.26 0.008 260)` | `oklch(1 0 0)` plus a soft shadow | Cards, list groups |
| `--popover` | `oklch(0.28 0.008 260)` | `oklch(1 0 0)` | Sheets, dialogs, menus, toasts, pill bar |
| `--muted` | `oklch(0.30 0.008 260)` | `oklch(0.955 0.005 80)` | Chips, skeletons, icon circles, secondary buttons |
| `--muted-foreground` | `oklch(0.74 0.01 260)` | `oklch(0.47 0.01 260)` | Secondary text |
| `--border` | `oklch(1 0 0 / 10%)` | `oklch(0.21 0.01 260 / 9%)` | Hairlines. Decorative only, never the only edge of a control |
| `--input` | `oklch(0.58 0.01 260)` | `oklch(0.62 0.01 260)` | Outlines of inputs, selects, checkboxes |
| `--primary` / `--ring` | `oklch(0.74 0.11 182)` | `oklch(0.51 0.09 186)` | Primary buttons, links, active nav, focus ring |
| `--primary-foreground` | `oklch(0.20 0.03 190)` | `oklch(0.99 0 0)` | Text on primary |
| `--cream` / `--cream-foreground` | `oklch(0.93 0.035 80)` / `oklch(0.22 0.02 60)` | same | Buttons and chips on covers only |
| `--destructive` | `oklch(0.70 0.17 25)` | `oklch(0.55 0.20 27)` | Delete actions, error text |
| `--destructive-foreground` | `oklch(0.20 0.03 25)` | `oklch(0.99 0 0)` | Text on the delete button |
| `--success` / `--success-foreground` | `oklch(0.32 0.05 150)` / `oklch(0.85 0.10 150)` | `oklch(0.95 0.04 150)` / `oklch(0.40 0.09 150)` | "Done", "Booked" chips |
| `--warning` / `--warning-foreground` | `oklch(0.34 0.05 80)` / `oklch(0.88 0.11 85)` | `oklch(0.96 0.05 85)` / `oklch(0.45 0.10 70)` | "Leave soon", overdue |
| `--scrim` | `oklch(0.12 0.01 260)` | same | Overlay behind sheets, dark backs for controls on covers |
| `--on-cover` | `oklch(0.99 0 0)` | same | Text on covers (covers are always dark) |

**Browser chrome (`theme-color`):** dark `#16181c`, light `#fbfaf7` (the exact hex of each `--background`). The PWA manifest uses `#16181c` for both (a manifest cannot follow the theme, so the splash is always dark).

**Tuned from the spec:** dark `--input` went from `0.52` to `0.58` lightness so control outlines pass 3:1 on cards (it measured 2.82 before). Two tokens were added that the spec implied: `--destructive-foreground` (text on the delete button) and `--scrim` / `--on-cover` (so no component needs raw black or white).

### Measured contrast

Measured on final colors (transparent tokens blended over their surface first). `/dev/ui` computes the same numbers live.

| Pair | Needs | Dark | Light |
|---|---|---|---|
| `foreground` on `background` | 4.5:1 | 16.24 | 16.97 |
| `foreground` on `card` | 4.5:1 | 14.25 | 17.72 |
| `foreground` on `popover` | 4.5:1 | 13.38 | 17.72 |
| `foreground` on `muted` | 4.5:1 | 12.50 | 15.54 |
| `muted-foreground` on `background` | 4.5:1 | 7.68 | 6.54 |
| `muted-foreground` on `card` | 4.5:1 | 6.74 | 6.82 |
| `muted-foreground` on `popover` | 4.5:1 | 6.33 | 6.82 |
| `muted-foreground` on `muted` | 4.5:1 | 5.91 | 5.98 |
| `primary-foreground` on `primary` | 4.5:1 | 8.18 | 5.33 |
| `primary` on `background` | 4.5:1 | 8.07 | 5.25 |
| `primary` on `card` | 4.5:1 | 7.08 | 5.48 |
| `cream-foreground` on `cream` | 4.5:1 | 14.11 | 14.11 |
| `destructive-foreground` on `destructive` | 4.5:1 | 6.33 | 5.22 |
| `destructive` on `card` | 4.5:1 | 5.39 | 5.37 |
| `destructive` on `popover` | 4.5:1 | 5.06 | 5.37 |
| `success-foreground` on `success` | 4.5:1 | 8.15 | 7.74 |
| `warning-foreground` on `warning` | 4.5:1 | 8.20 | 6.77 |
| `input` on `background` | 3:1 | 4.14 | 3.49 |
| `input` on `card` | 3:1 | 3.63 | 3.64 |
| `input` on `popover` | 3:1 | 3.41 | 3.64 |
| `ring` on `background` | 3:1 | 8.07 | 5.25 |
| `ring` on `card` | 3:1 | 7.08 | 5.48 |
| White text on a cover, lower half, brightest blob | 4.5:1 | 6.11 | same |
| Cream text on a cover, lower half, brightest blob | 4.5:1 | 4.96 | same |

## Spacing and layout

- Base unit 4px (Tailwind's scale). Common steps: 8, 12, 16, 24, 32, 48.
- **Page gutter** (`px-gutter`): 16px below 640px, 24px from 640px, 40px from 1024px, 56px from 1440px.
- **Full width.** Content spans the window between the gutters at every width. If long text ever reads badly on a big monitor, cap text blocks at about 720px with one token; components don't change.
- **Cards:** padding 16px (phone) and 20px (from 640px). Gap between cards 12px (phone) and 16px (wide). Gap between page sections 32px (`AppShell` does this).
- **Card grids:** `grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]` (1 column on a phone, 3 at 1024px, 4 at 1440px and wider).
- **Bottom clearance:** pages with the pill bar get `pb-pill-nav` (`AppShell` adds it when you pass `nav`).
- **Safe areas:** headers pad by `env(safe-area-inset-top)` (the installed app's status bar is translucent). Sheets and the pill bar respect `env(safe-area-inset-bottom)`.
- **Breakpoints:** Tailwind defaults. `md` (768px) is where sheets become dialogs.

## Radius

| Utility | Value | Use |
|---|---|---|
| `rounded-xl` | 24px | Cards, sheets (top corners), dialogs, hero cards |
| `rounded-lg` | 20px | Covers and images inside cards |
| `rounded-md` | 16px | Menus, tooltips, select menus, textarea |
| `rounded-sm` | 12px | Skeleton blocks, small tiles, menu items |
| `rounded-full` | pill | Buttons, inputs, selects, chips, pill bar, icon buttons, avatars, toasts |

Textarea is the one control that is not a pill.

## Motion

| Token | Value | Use |
|---|---|---|
| `--duration-fast` | 150ms | Press feedback, hover, chip toggle |
| `--duration-base` | 200ms | Toasts, menus, pill bar highlight |
| `--duration-slow` | 250ms | Sheets and dialogs |
| `ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Everything entering |

- Buttons and interactive cards use the `press` utility: they shrink to 0.97 while pressed.
- **Reduced motion:** when the device asks for it, nothing slides, scales or shimmers (a global rule in `src/index.css`, plus an explicit override for vaul's drawer, which animates itself). `press` only scales when motion is allowed.

## Elevation and focus

- **Dark:** layers separate by lightness (`background` < `card` < `popover`). The only shadow is under floating things (pill bar, sheets, menus, toasts).
- **Light:** cards get `shadow-card` (very soft); floating things get `shadow-float`.
- **Focus:** `focus-visible` only, a 2px `--ring` outline with a 2px offset, everywhere. Inside `.on-cover` the ring is cream.

## Glass

Every surface is glass (spec 0018 follow up). The page background is a soft mesh of teal, dusk blue and warm glow (`body::before` in `src/index.css`). `--card`, `--popover` and `--muted` are see through colours, and `.bg-card` and `.bg-popover` blur what is behind them (`blur(20px) saturate(1.5)`). Cards are lightly tinted, menus, sheets, dialogs and the sidebar are more solid so text stays readable. Sticky bars use `bg-background/60 backdrop-blur-xl`. The contrast numbers above were measured on solid surfaces and need a re check on glass.

Boxes (`bg-card` with `rounded-lg` or `rounded-xl`) share one look: a 1px border, `--radius-md` corners and no shadow.

There is no accent colour. `--primary` is plain ink and filled primary surfaces are clear glass; the page glows are grey.

## Theme switching

- Preference `'system' | 'light' | 'dark'`, stored per device in `localStorage['theme']` (missing or unreadable means system). It never leaves the device.
- `index.html` applies it before first paint, so there is no flash. `src/lib/theme.ts` keeps it in sync, follows the device live while the preference is `system`, and updates `theme-color`.
- `useTheme()` returns `{ preference, resolved, setThemePreference, toggle }`.
- `ThemeToggle` (in every `PageHeader`) flips light and dark. "Use device theme" lives in the `AccountMenu` (shown only when a theme was picked by hand) and on `/dev/ui`.
- The opening screen (`/`), `/trips/new`, `/sign-in` and `/sign-up` are always dark: they call `useForceDarkChrome()` so the browser chrome matches, and the sign in pages wrap themselves in the `dark` class so the form below the cover uses the dark tokens too.
- iOS draws white status bar text over the app (`black-translucent`). In the light theme `AppShell` paints a near black strip under the status bar so the clock stays readable. Pass `statusStrip={false}` when a cover sits at the top.

## Icons

- `lucide-react`, stroke 1.5. 20px inside controls, 24px for nav and empty states, 16px for the public mark.
- Data stores **our** short keys, never Lucide names. All lookups go through `src/lib/icons.ts`. Unknown keys show the fallback (`Circle`) instead of failing.
- Category icons are monochrome: the icon in `--foreground` inside a 40px `--muted` circle (`IconCircle`). No color coding.
- `BOOKING_ICONS` and `CONTACT_ICONS` are full records over their enums: a new booking type or role without an icon fails the type check.

| Map | Key → Lucide icon |
|---|---|
| `CATEGORY_ICONS` (pickable) | `activity` Compass, `meal` UtensilsCrossed, `stay` BedDouble, `transfer` Route, `sightseeing` Camera, `landmark` Landmark, `museum` Building2, `beach` TreePalm, `hike` Mountain, `nature` Trees, `walk` Footprints, `coffee` Coffee, `drinks` Wine, `shopping` ShoppingBag, `show` Drama, `music` Music, `spa` Sparkles, `sport` Bike, `boat` Ship, `temple` Flower2, `kids` Baby, `rest` Sofa, `photo` Aperture, `other` Tag |
| `BOOKING_ICONS` | `flight` Plane, `train` TrainFront, `bus` Bus, `hotel` Hotel, `car_rental` Car, `event` Ticket, `other` FileText |
| `CONTACT_ICONS` | `driver` CarTaxiFront, `hotel` Hotel, `guide` Flag, `emergency` Siren, `other` User |
| `NAV_ICONS` | `today` Sun, `plan` CalendarDays, `tickets` Ticket, `more` Ellipsis |
| Fallback | `Circle` |

All names were confirmed against the installed `lucide-react` 1.84.

## Covers

A cover is a photo over a gradient (spec 0008). What shows, in order:

1. **Your own photo** for that trip, kept only on this device (IndexedDB through Dexie, `src/lib/device-db.ts`). Never uploaded, never on public screens.
2. **The trip's place photo** (`coverPhoto`), chosen once for the whole group from Unsplash. Public level, so it shows on the invite preview and the shared itinerary.
3. **The gradient preset** (`cover`): a base color, three large blurred blobs, a light film grain. Shown whenever there is no photo, and under a photo while it loads.

`useTripCover(tripId, coverPhoto)` in `src/lib/cover-image.ts` resolves this for signed in screens; public screens use `placeImage(coverPhoto)`. Pass the result to `Cover`, `Hero` or `CoverCard` as `image`.

- **Loading:** the photo's own placeholder colour (from its data), then the image fades in over `--duration-slow`. A failed image leaves the gradient. Images are hotlinked from `images.unsplash.com` with a `srcset` (480 to 2400px); the browser picks the size. The service worker keeps up to 200 seen photos for offline.
- **Text on photos:** text sits on the lower half only, over the bottom fade (clear at 15%, 62% dark at the middle, 80% at the bottom). Full screen photos (opening screen, wheel, destination) add an even `bg-scrim/25` to `/60` wash on top. Real photos can be bright, so never put text on the upper half without a scrim behind it.
- **Credit:** `PhotoCredit` ("Photo by <name> on Unsplash", both linked) sits small in a bottom corner of full photo views only: the opening screen, the wheel background, the destination step, the trip header, the invite preview. Never on cards, tiles or chips. Unsplash requires it.
- **Bundled scenery:** `public/scenery/opening.webp` with its credit in `src/lib/scenery.ts` (signed out, and the default background). Swap both together.
- **Gradient keys** live in `COVER_PRESETS` (`shared/schema/trip.ts`). **Append only:** removing or renaming a key needs a data migration and a new spec. Styles live in `COVER_STYLES` (`src/lib/covers.ts`). Unknown keys render `dusk`.
- **Grow transition:** a cover carries `view-transition-name: cover-<tripId>` (`coverTransitionName`), and links into a trip use the router's `viewTransition`, so a card grows into the trip header. Off under reduced motion.

| Key | Mood |
|---|---|
| `sunrise` | peach, coral, soft gold |
| `ocean` | deep blue, teal, foam white |
| `forest` | pine, moss, mist grey |
| `mountain` | slate blue, stone, snow |
| `desert` | sand, terracotta, dusty rose |
| `city` | charcoal, amber lights, steel blue |
| `snow` | ice blue, white, pale lilac |
| `lagoon` | turquoise, aqua, sand |
| `dusk` | indigo, plum, warm orange (default and fallback) |
| `countryside` | sage, wheat, sky |

Put text on the lower half of a cover only, in `text-on-cover` (or cream). Inside `Cover`, the focus ring is cream automatically.

## Components

All are on `/dev/ui` with their variants and states. Base controls are shadcn components restyled to these tokens. **Re-running the shadcn CLI on one overwrites our styling**, so merge any upstream update by hand. (`components.json` exists for adding new ones.)

### Core controls (`src/components/ui/`)

| Component | Variants and notes | Use it for |
|---|---|---|
| `Button` | `primary` (teal), `secondary` (muted), `ghost`, `outline`, `cream` (covers only), `destructive`; sizes `md` (44px), `lg` (52px), `icon` (44px circle, needs `aria-label`); `loading` shows a spinner and sets `aria-busy` | Every action. One `primary` per area |
| `Input` | 48px pill, 16px text; `aria-invalid` turns the outline red | Single line text |
| `Textarea` | 16px corners (the one non pill control), grows with content | Notes |
| `PasswordInput` (`src/components/password-field.tsx`) | `Input` with a 44px show or hide eye button inside the pill (`aria-pressed`) | Every password field, inside a `Field` |
| `Field` | Label, hint, error. Wires `id`, `aria-describedby` and `aria-invalid` onto its one child, so `<Field label="Name"><Input {...register('name')} /></Field>` works with React Hook Form | Wrapping any control |
| `Select` | Pill trigger like `Input`, menu in `--popover` | Picking from a short list |
| `DateField`, `TimeField` (`src/components/date-field.tsx`) | Native pickers styled as pills. Values are `YYYY-MM-DD` and `HH:mm` strings | Dates and times (native pickers are best on phones and work offline) |
| `Switch`, `Checkbox` | 44px hit area around the visual control | On and off settings; checklists |
| `Chip` | `neutral`, `success`, `warning`, `cream` (covers only); text in `text-label` | Status and meta pills. Always with text |
| `ToggleChip` | `selected`, uses `aria-pressed` | Filters |
| `Label`, `Avatar`, `Skeleton`, `Tooltip`, `DropdownMenu`, `Dialog`, `Drawer`, `AlertDialog` | Building blocks; prefer the app pieces below | |

### Containers (`src/components/`)

| Component | Notes | Use it for |
|---|---|---|
| `Card` | 24px corners; `variant="interactive"` with `asChild` makes the whole card one link or button; `padded={false}` for edge to edge content | Grouping content |
| `CoverCard` | `Cover` with a serif title and meta line on the fade, optional `badge` and `footer`; pass `link` to make it one link | Trip cards |
| `Cover` | See Covers | Any cover surface |
| `ListGroup` + `ListRow` | Rows with icon circle, title, meta, trailing slot (chevron, chip, switch); 56px minimum; hairlines between rows; `asChild` makes a row one link or button | Settings, contacts, any list |
| `IconCircle` | 40, 48 or 56px muted circle | Leading icons |
| `SectionHeader` | `text-label` title plus an optional action | Naming a section |
| `PageHeader` | Back button (pass `back={<Link to="..." />}`), optional `eyebrow` and serif `display` word, `text-title` h1, `actions`, `ThemeToggle` last; `variant="transparent"` sits on a cover | Top of every signed in screen |
| `Hero` | Full bleed `Cover`, top bar, wordmark, `text-display-xl` headline, an uppercase line (14px, white, wraps), actions; `size="full"` (welcome, text block about two thirds down) or `header` (44vh, trip header); `tint` adds an even dark wash for a moodier, photo like look; `as="h2"` when it is not the page title | Welcome, sign in, trip header, shared itinerary header |
| `AuthLayout` (`src/components/auth-layout.tsx`) | Tinted dusk `Hero` across the top (30dvh) with the wordmark linking to `/welcome`, a serif title and a line; the form below on the dark page, at most 448px wide. Always dark. Also exports `OrDivider` and `FormMessage` (`error` with `role="alert"`, or `note`) | `/sign-in`, `/sign-up` |
| `AppShell` | Gutters, safe areas, section gaps, the light theme status strip; pass `nav` for the pill bar (adds bottom clearance and lifts toasts above it) | Wrapping every screen |
| `PillNav` | Floating, bottom center, never wider than its items; items are router links `{ label, icon, to, params, ... }`; active item is a teal pill with its label (`aria-current="page"`), others icon only with a tooltip; the highlight slides; hides while the phone keyboard is open | Inside a trip: Today, Plan, Tickets, More |

### Overlays and feedback

| Component | Notes | Use it for |
|---|---|---|
| `ResponsiveSheet` | Bottom sheet below 768px (swipe down to close), centered dialog from 768px (max 560px), same props: `open`, `onOpenChange`, `title`, `description`, `children`, `footer`. The form is picked when it opens and kept while open. Focus moves in, is trapped, and returns to whatever opened it | Every form or picker that isn't a full page |
| `ConfirmDialog` | Title, body, confirm, cancel; `destructive` makes confirm red and starts focus on Cancel | Anything hard to undo |
| `Toaster` / `toast()` | Bottom center pill, at most 420px wide, just above the pill bar; swipe to dismiss; one optional action (`toast('Deleted', { action: { label: 'Undo', onClick } })`) | Short confirmations |
| `DropdownMenu` | Items with icons, `variant="destructive"` for delete | Overflow actions on cards and rows |
| `Tooltip` | Hover and keyboard focus only. Anything that matters on touch must also open by tap (as `PublicMark` does) | Naming icon only controls |
| `Skeleton` | Soft shimmer, still under reduced motion | Loading |
| `EmptyState` | Icon circle, serif title, one line, optional action | Nothing here yet |
| `ErrorState` | Same layout, alert icon, Retry; announced to screen readers | Load failures |
| `NotFound` | "Nothing here", Go home. The root route's `notFoundComponent` | Unknown paths, `/dev/ui` in production |
| `PublicMark` | 16px globe, label "Shown on the shared itinerary", tooltip on hover, focus or tap. Shows only for `public` and `public_if_costs` (read with `levelAt` from `shared/privacy.ts`). A display hint only; the server projection decides what is public | Fields that appear on the shared itinerary |

### Photo journey (spec 0008)

All on `/dev/ui` under "Photo covers, carousel and wheel".

| Component | Notes |
|---|---|
| `TripPhotoCard` | A trip as a big photo card: cover edge to edge, cream stage badge top left ("Live", "In 10 days", "Ended 4 Mar"), serif name, dates and avatars on the fade. `shape="tall"` (3:4, carousel) or `tile` (4:5, grid). No credit |
| `NewTripCard` | Dashed card with a plus, same shapes, ends the carousel and starts the grid |
| `TripCarousel` | Sideways row on native scroll snap: momentum by swipe or trackpad, a vertical mouse wheel moves one card, mouse drag, arrow buttons from 768px, Left and Right keys. Focused card full size, neighbours 92% and dimmed (no scaling under reduced motion) |
| `DestinationWheel` | A listbox that scrolls vertically and snaps, drawn as a semicircle on the left: each name's arc offset, size and fade come from its distance to the centre. Up and Down move one, Enter opens or picks, a letter jumps into search |
| `PhotoStack` | Up to 8 place photos stacked, swipe, arrows or keys; credit under it; a gradient with "Photos need a connection" or "No photos found" when empty |
| `PhotoBackdrop` | Fixed full screen photo that crossfades as the image changes, with a scrim; the gradient underneath while loading |
| `GlassPanel` | `bg-scrim/55` with `backdrop-blur-xl` and an `on-cover/15` hairline; `bg-scrim/80` where blur is unsupported |
| `PhotoCredit` | The Unsplash credit line, on covers only |
| `CoverSheet` | Trip > More > Cover: choose a place photo, use or remove your own, remove the place photo |
| `PlaceSearchSheet` | Countries and states by name, accents ignored; the ODbL place data credit at the bottom |

### Travel pieces

All take plain props and fetch nothing.

| Component | Notes |
|---|---|
| `Timeline` + `TimelineRow` | Time (`text-data`, India time) or "Any time", category icon circle, title, place, meta, optional public mark, `done` state (muted plus a check); a hairline joins rows. The caller computes `done` with `isItemDone` |
| `TicketCard` | Booking icon, title, date and time, route (from → to, or venue), big booking reference with a copy button (toasts "Copied"; without clipboard access it selects the text and says so), a labelled grid of fields, attachment slot |
| `Countdown` | "in 2h 15m", "in 3 days", "now", "started 20m ago"; updates every 30 seconds; screen readers hear it only when the text changes |
| `AvatarStack` | Initials only, up to 4 plus "+N" (`Avatar` also takes an `AvatarImage` for a Google photo, used by `AccountMenu`); `surface` sets the ring color behind each circle |
| `CoverPicker` | Grid of cover tiles in a `ResponsiveSheet`, radio group semantics |
| `IconPicker` | Every `CATEGORY_ICONS` key as a 48px circle in a `ResponsiveSheet`, radio group semantics, the chosen one teal |
| `ThemeToggle` | Moon in light, sun in dark; `variant="cream"` on covers |
| `AccountMenu` | Avatar button (Google photo, else initials) in `PageHeader` `actions`; menu shows name and email, "Use device theme", "Sign out" with a confirm. Offline, sign out only says "Connect to the internet to sign out." |
| `GoogleButton` | "Continue with Google" in `secondary`, the G drawn in `currentColor`; renders nothing unless `/api/config` says Google is set up | Sign in pages |

### Formatting helpers (`shared/time.ts`)

- `formatTimeIst(iso)` → `"14:05"` (India time, 24 hour).
- `formatDayLabel('2026-03-04')` → `"Wed 4 Mar"` (parsed at noon UTC so it never shifts a day).
- `formatRelative(targetIso, now)` → the countdown strings, rounded down.

## Do and don't

- **Do** start every screen from `AppShell` plus `PageHeader` (or `Hero`), and build sections with `SectionHeader` and cards.
- **Do** use `ResponsiveSheet` for forms and pickers rather than a separate page, and `ConfirmDialog` before deleting.
- **Do** check new screens in both themes and at 390px, 1024px and 1440px.
- **Don't** add a new color, radius or font size inline. Add a token in `src/index.css` and record it here.
- **Don't** put serif text below 24px, or anything below 12px.
- **Don't** use cream or white text anywhere except on a cover.
- **Don't** store Lucide names in data; add a key to the registry.
