# Client (React app)

## Overview

The installable phone app. File based routes, TanStack Query as the only data cache (saved on the phone), and an offline queue for changes made without a signal. It talks to the Hono API through a typed client and never holds secrets.

## Key files

| File                                      | Owns                                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/routes/`                             | TanStack Router file routes. `_app` is the signed in area, `s.$slug.tsx` is the public shared page outside it, `dev.ui.tsx` is the component showcase. Files starting with `-` are helpers, not routes |
| `src/lib/api.ts`                          | The typed API client (`hc<AppType>`). Only types come from the server                                                                                                                                  |
| `src/lib/query.ts`                        | The one `QueryClient`                                                                                                                                                                                  |
| `src/lib/offline-queue.ts`                | `defineOffline`: registers a change that may wait for a signal, replayed in order per trip                                                                                                             |
| `src/lib/optimistic.ts`                   | Shows a change on screen at once, using the server's own domain code                                                                                                                                   |
| `src/lib/device-db.ts`, `device-store.ts` | Dexie (IndexedDB) storage on the device                                                                                                                                                                |
| `src/lib/itinerary-read.ts`               | Sends an itinerary's text (cleaned in `shared/itinerary-read.ts`) to the server, which reads it with Gemini (spec 0026)                                                                                |
| `src/lib/*-rules.ts`, `*-parse.ts`        | Plain logic with tests in `tests/`                                                                                                                                                                     |
| `src/components/ui/`                      | Radix based shadcn primitives. The rest of `src/components/` are feature pieces (`*-sheet.tsx`, `*-parts.tsx`)                                                                                         |

## Conventions

- A data module (for example `src/lib/items.ts`) exports a `xQuery(tripId)` query options factory with a key like `['items', tripId]`, and registers its writes with `defineOffline`.
- Screens that need a signal use `useOnline()` and say so; nothing for sharing is queued.
- Pages only for the owner redirect in `beforeLoad` (see the Share route). The server checks the role again.
- Use the `@/` alias for `src/` inside app code only.
- Heavy libraries load on demand with a dynamic import and stay out of the service worker precache (`vite.config.ts`): the ticket reader under `/ocr/` and the PDF maker with its fonts under `/pdf-fonts/`.
- Look and feel follows `design.md` and the tokens in `src/index.css`.

## Gotchas

- A `*-rules.ts` or similar file that a test imports is typechecked by `tsconfig.server.json` (nodenext, no DOM, no `@/`). Give it relative imports ending in `.js` and no `window` or `document`. Put browser code in a sibling file, as `pdf-delivery.ts` (pure) and `pdf.ts` (browser) do.
- `pdf-text.ts` reads text out of tickets with pdfjs. `pdf.ts`, `pdf-rules.ts` and `pdf-delivery.ts` make the itinerary PDF with pdfmake. They are unrelated.
- The public page must not use anything that needs a signed in session.

## Related specs

- [0003 design system](../docs/specs/0003-design-system-ui-foundation)
- [0011 install and offline use](../docs/specs/0011-install-offline-use)
- [0024 shareable itinerary link](../docs/specs/0024-shareable-itinerary-link.md)
- [0025 itinerary PDF](../docs/specs/0025-itinerary-pdf.md)
- [0026 itinerary reading with Gemini](../docs/specs/0026-itinerary-reading-with-gemini.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
