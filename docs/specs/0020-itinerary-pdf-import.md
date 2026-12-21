# 0020 · Import a trip itinerary from a PDF

**Status**: Assumed. Superseded by [0026](./0026-itinerary-reading-with-gemini.md): the plain rules below were replaced by reading with Gemini
**Date**: 2026-12-19
**Authorized by**: Kunika, during /develop

## Owed decision
How a whole-trip itinerary PDF becomes plan items on the right days, with no API key and no cost.

## Assumption built on
- Same as 0019: the PDF is read on the device with PDF.js; nothing is uploaded to be read.
- Plain rules: a line like "Day 3" or one holding a date opens that day; lines under it are its items, with a
  start (and end) time when the line begins with one or says "at 1 pm". Lines with no time are untimed items.
- A review step comes first: items are listed by day with a tick each. Items already in the plan start unticked.
- Slanted text (a watermark) is ignored. Reading stops at "Inclusions", "Cancellation Policy" and similar headings.
- A heading like "1st Day" or "Day 1" opens a day; a name under a lone "1st" becomes the day's title when it has none.
- A long line is its first sentence as the title and the rest as the note; wrapped lines are joined.
- Only PDFs with real text. Scans and photos wait for text recognition.

## Code area
`src/lib/itinerary-parse.ts`, `src/components/itinerary-import.tsx`, `src/components/plan-view.tsx`

## Requirements
- Plan has "Import itinerary"; choosing a PDF opens a list of what was found, by day.
- Adding creates the ticked items through the normal offline queue, in the PDF's order.
- Days outside the trip are left out and counted. A PDF with no day headings says so.

## Ratify
Recorded by /develop, not deliberated. Run `/architect itinerary import` to ratify.
