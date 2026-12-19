# 0021 · Read tickets and itineraries from photos and screenshots

**Status**: Assumed
**Date**: 2026-12-19
**Authorized by**: Kunika, during /develop

## Owed decision
How to read text out of a picture with no API key and no cost, then use the PDF rules (0019, 0020).

## Assumption built on
- Text recognition runs on the device with Tesseract (open source, WebAssembly). Nothing is uploaded.
- Its worker, engine and English language data (about 3 MB) are copied from node_modules to `/ocr/` by
  `vite.config.ts` (dev and build), so no CDN is called. They are cached on first use and not at install.
- A picture is scaled to 2200 px, made grey and given more contrast, then read. A PDF with no text of its own
  is drawn page by page (first 4) and read the same way.
- The text goes through the same rules as a PDF's. The form says it was read from a picture and to check it.
- English only. Other scripts and handwriting are not read.

## Code area
`src/lib/ocr-text.ts`, `src/lib/read-document.ts`, `src/lib/pdf-text.ts`, `src/components/ticket-pdf-button.tsx`,
`src/components/itinerary-import.tsx`, `vite.config.ts`

## Requirements
- "Fill from a ticket" and "Import itinerary" accept a PDF, a photo or a screenshot.
- Progress shows while a picture is read. A picture with no readable text says so and changes nothing.

## Ratify
Recorded by /develop, not deliberated. Run `/architect photo ticket reading` to ratify.
