# 0019 · Fill a booking from a PDF ticket

**Status**: Assumed
**Date**: 2026-12-05
**Authorized by**: Kunika, during /develop

## Owed decision
How to read tickets and fill the booking form, with no API key and no cost.

## Assumption built on
- Reading happens on the device. PDF text is read with PDF.js (open source); nothing is uploaded to be read.
- Simple rules pick out the details. What they cannot find stays empty. You check the form before saving.
- Only PDFs with real text for now. Scanned PDFs and photos need text recognition (a later step). Itinerary
  upload and an optional free AI reader come after that.
- The chosen PDF is added to the booking's files, so it is uploaded on save like any attached file.

## Code area
`src/lib/ticket-parse.ts`, `src/lib/pdf-text.ts`, `src/components/booking-sheet.tsx`, `vite.config.ts`

## Requirements
- From "Add a booking" you can choose a PDF and get the form filled: type, reference, provider, dates, times,
  from, to, and the type's own fields where found.
- The form says what it filled and what to check. Nothing is saved until you press Add.
- A PDF with no readable text says so and changes nothing.
- A PDF holding several flights lists them to tick, and adds one booking for each, the PDF attached to every one.
- Dates printed as issue or booking dates are not taken as the travel date.

## Ratify
This decision was recorded by /develop, not deliberated. Run `/architect fill tickets from uploads`
to deliberate and ratify it. It stays flagged as an owed decision.
