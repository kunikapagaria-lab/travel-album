# 0020 · Import a trip itinerary from a PDF

**Status**: Assumed
**Date**: 2026-12-19
**Authorized by**: Kunika, during /develop

## Owed decision
How a whole-trip itinerary PDF becomes plan items on the right days, with no API key and no cost.

## Assumption built on
- Same as 0019: the PDF is read on the device with PDF.js; nothing is uploaded to be read.
- Plain rules: a line like "Day 3" or one holding a date opens that day; lines under it are its items, with a
  start (and end) time when the line begins with one or says "at 1 pm". Lines with no time are untimed items.
- A review step comes first: items are listed by day with a tick each. Items already in the plan start unticked.
- Only PDFs with real text. Scans and photos wait for text recognition.

## Code area
`src/lib/itinerary-parse.ts`, `src/components/itinerary-import.tsx`, `src/components/plan-view.tsx`

## Requirements
- Plan has "Import itinerary"; choosing a PDF opens a list of what was found, by day.
- Adding creates the ticked items through the normal offline queue, in the PDF's order.
- Days outside the trip are left out and counted. A PDF with no day headings says so.

## Ratify
Recorded by /develop, not deliberated. Run `/architect itinerary import` to ratify.
