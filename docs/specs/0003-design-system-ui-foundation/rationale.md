# 0003. Design system and UI foundation: rationale

Decision record for [index.md](index.md). `/develop` builds from index.md and can skip this file.

## Context

> ⚠️ Premise note: both reference screenshots get most of their richness from large photos (a hiker on a mountain, the Eiffel Tower). Trip Album cannot show photos on shared screens: photos never leave a person's device (scope and spec 0002), and a trip's `cover` is a preset key, not an upload. Copying the references literally would leave every trip card and hero as an empty dark box. The right framing is to treat the cover presets as the "photo" of every shared screen and design them with care, which this spec does (mesh gradients now, bundled photos later under the same keys).

> ⚠️ Premise note: a premium minimal style tends toward thin, small, low contrast grey text. This app is read on the road: in sunlight, on a moving bus, at a glance before boarding. Small grey text there means a missed seat number or time. The look is kept, but with a hard readability floor (16px body, 12px minimum, WCAG AA contrast in both themes, 44px touch targets).

Trip Album is a mobile first PWA (an installable web app) for one builder and small groups. The stack is settled in spec 0001: React, Vite, Tailwind CSS v4, and shadcn/ui on Radix, with theme tokens as CSS variables and dark mode through a `dark` class. Right now the app runs on placeholder shadcn tokens with a teal primary and follows only the system theme. There is no `design.md`, no component library beyond one update prompt, and no `AGENTS.md`.

Every Release 1 feature (sign in, trips, itinerary, bookings, contacts, Today) will add screens. Without a settled visual language, each one would make its own choices about type, spacing, color, and touch behavior, and the app would feel stitched together. The scope also asks for light and dark themes, and spec 0002 hands two concrete jobs to this feature: the trip cover preset list and the category icons.

The forces are: a solo builder with no designer; a strong visual reference (dark, serif display type, big rounded cards, a floating pill bar); readability outdoors; offline use (fonts and covers must work with no network); public pages that must contain nothing private; and wide screens that must feel the same as the phone rather than like a stretched phone.

## Options considered

### Option 1: shadcn/ui restyled with our own tokens and app pieces

Keep shadcn/ui (already chosen in spec 0001), replace its tokens with a full custom set taken from the references, restyle the components to pills and 24px cards, and add a small set of app components (pill bar, hero, cover, timeline row, ticket card, countdown). Document everything in `design.md`, with a dev only showcase page.

**Pros**:
- Builds on the stack already decided; Radix gives accessible keyboard and focus behavior for free.
- You own the component code, so the premium look is not fighting a library's defaults.
- Tokens as CSS variables make light and dark a matter of two token sets.

**Cons**:
- Restyled components drift from upstream shadcn; updating one means merging by hand.
- More up front work than using defaults.

### Option 2: shadcn/ui defaults with only a color and font change

Keep shadcn's default styles (10px radius, its spacing and component shapes) and change only the palette and fonts.

**Pros**:
- Fastest to build; upstream updates apply cleanly.
- Very well known look, easy for any agent to extend.

**Cons**:
- Looks like every other shadcn app; nowhere near the references' pill and large card shapes.
- No floating nav, hero, or travel pieces, so each feature would invent its own.

### Option 3: Radix primitives directly with fully custom styling

Skip shadcn and build every component straight on Radix primitives (and vaul for sheets) with our own Tailwind classes.

**Pros**:
- Total control, no copied code to maintain.
- Smallest possible styles, nothing unused.

**Cons**:
- Rewrites what shadcn already gives (variants, wiring, accessible patterns), for one person with no deadline but limited time.
- Contradicts spec 0001's UI choice without a strong reason.

### Option 4: A different styled component library

Swap to a fully styled kit with its own theming system.

**Pros**:
- Many ready made components, including date pickers and complex inputs.

**Cons**:
- Replaces a stack decision already made and scaffolded; the theme system would fight the reference look; heavier bundle for a PWA.

## Rationale

Option 1 is the only one that reaches the reference look while keeping the stack from spec 0001. Option 2 cannot produce the pill shapes, the floating bar, or the serif heroes without per feature hacks, which is exactly the inconsistency this feature exists to prevent. Option 3 spends a solo builder's time rewriting what shadcn already provides. Option 4 reopens a settled decision for no gain. The manual merge cost of restyled shadcn components is small: they are copied into the repo and rarely need upstream updates.

The finer choices, each made with you in the design conversation:

- **Design source**: your two screenshots, saved to `docs/design-refs/` so `/develop` sees the same thing.
- **Feel**: premium minimal (you chose it over the warm journal direction I suggested), held to a readability floor because of the outdoor use (premise note above).
- **Theme**: follow the system, designed dark first to match the references, with light as a careful translation (warm off white page, white cards). Runner up: always start dark, rejected because it ignores people who use light mode.
- **Toggle**: a header button (your choice over a profile menu item). It follows the device until tapped, then remembers per device. "Follow device again" lives in the profile menu (#5), not behind a long press, because a long press is invisible and not keyboard reachable. Runner up: a three state cycle button, rejected because people tap past the state they want.
- **Brand color**: teal stays (no icon regeneration), used for actions; cream only on covers, as in the FarAway reference.
- **Bases**: cool charcoal dark (teal and covers glow on it; warm graphite made teal muddy) and warm off white light.
- **Fonts**: Instrument Serif for display (closest free match to both references; runner up Playfair Display, wider so long trip names wrap sooner) and Inter for text (tabular numbers for times and references; runner up Geist). Self hosted through Fontsource rather than Google Fonts, because an installed PWA must render offline and the service worker already precaches `woff2`.
- **Shape**: 24px cards and pill controls, matching the reference.
- **Navigation**: a floating pill bar inside a trip (Today, Plan, Tickets, More), with the trip list as home. Runner up: a global bar like the reference (Home, Add, Profile), rejected because trip sections would move to hard to reach top tabs.
- **Wide screens**: same look and the same pill bar, with everything stretched to full width (your choice). I recommended capping text width at about 720px; the tradeoff is recorded in Consequences, and adding a cap later is one token.
- **Overlays**: one responsive sheet (bottom sheet on phones, dialog from 768px). Runner up: full page forms, which lose the quick layered feel.
- **Toasts**: Sonner, shadcn's toast. **Icons**: Lucide at stroke 1.5, monochrome category icons (premium minimal; runner up muted tints per category). **Motion**: subtle and quick, off under reduced motion.
- **Covers**: mesh gradients with grain for now (your choice over bundled photos), ten keys (the six existing plus `snow`, `lagoon`, `dusk`, `countryside`), with place names kept so photos can replace them later without a data change. Runner up: color named keys, rejected because they stop making sense once photos arrive.
- **Privacy cue**: mark only public things with a globe (your choice; group is the normal case, so marking it adds noise).
- **Welcome screen**: built now with the real copy, so the design system is judged on a real screen (Skateboard), with sign in wired later in #5.

Calls I made without asking (implementation details):
- **Showcase exclusion**: a `beforeLoad` guard that throws `notFound()` outside dev. Runner up: excluding the route file from the router plugin in production, rejected because the generated route tree would then differ between dev and build.
- **Date and time inputs**: native inputs styled as pills. They are the best pickers on phones, accessible, and offline. Runner up: a shadcn calendar in a popover, which is heavier and worse by touch.
- **Display formatting**: `Intl.DateTimeFormat` with `Asia/Kolkata` in `shared/time.ts`, so there is no new dependency. Spec 0001 names date-fns with `@date-fns/tz` for time handling, and it can still be added when date math needs it; plain formatting does not.
- **Icon keys**: our own short keys stored in data, mapped to Lucide in one registry, so data never stores a library's component names. Runner up: storing Lucide names directly, rejected because Lucide renames icons now and then.
- **Contrast checking**: live ratio labels on `/dev/ui` computed with `culori`, so every token change is checked where it is seen. Runner up: a Vitest test over a duplicated token list, rejected because the token values would live in two places.
- **Pill bar and keyboard**: hide the bar while the on screen keyboard is open, so it never covers an input.
- **Manifest splash**: dark (`#1a1c20`), since the app is designed dark first and a manifest cannot follow the theme.
- **Agent Skills and MCP**: none searched for the new libraries (your choice; they are small pieces shadcn wraps, and the shadcn skill and MCP were already declined in spec 0001).
