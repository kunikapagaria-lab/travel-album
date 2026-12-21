# 0026 · Read an itinerary with Gemini

**Status**: Decided by the owner
**Date**: 2026-12-22
**Authorized by**: Kunika, in conversation (asked for the API key route as the only option, on the free tier, with the old importer removed)

## Decision
Itinerary import (spec 0020) no longer uses plain rules. The text of the PDF, photo or screenshot is still read on the
device (PDF.js, Tesseract), then sent to Google's Gemini through the server, which turns it into days, hotels and
named places. The rule based reader (`itinerary-parse.ts` and its helpers) is removed, with no fallback.

This is an exception to "no paid services and no API keys": the key is a free tier Google AI Studio key, no billing
account is linked, and it lives only on the server (`GEMINI_API_KEY`).

## Why
Agents lay out hotels and days in many ways. Rules could be taught one layout at a time; a model reads any of them,
writes the hotel's name in place of "check in to the hotel", names the place for each stop, and splits lists of places.

## What it costs, accepted
- The itinerary text leaves the device. On the unpaid tier Google may use it to improve its products, so personal and
  payment lines are removed first (name, greeting, phone, email, price, bank, booking id, who is travelling), on the
  phone and again on the server, and the small print after the plan is cut. The file itself is never uploaded.
- Import needs internet and is limited by the free quota, which is shared by everyone. The app caps each person
  (`AI_READS_PER_USER_DAY`, default 5) and the whole app (`AI_READS_PER_DAY`, default 100) per India day, counted in
  the `aiUsage` collection, so one person cannot use it all. A read that fails is given back.
- A model can be wrong. The server keeps a place only when its name appears in the file's text, leaves out days outside
  the trip, drops bad times, and caps lengths. The person still ticks what to add.
- If Google changes or ends the free tier, import stops working until another route is chosen.

## Scope: the whole trip, not only the plan
One upload fills every page the file has information for, each through that page's own record and the offline queue:
- **Plan**: days and items, as before (hotels as "Check-in at <hotel>").
- **Tickets**: a hotel booking per stay (name, town, check-in, check-out, rooms and meal plan, price when stated), one
  booking for transport used for the trip, and flights, trains or buses listed with numbers.
- **Contacts**: each phone number written in the file, with its role; a hotel's number is linked to its booking.
- **Money**: the trip total as the budget (owner only, and only while no budget is set).
- **Prep**: to dos (things to carry, arrange or budget for) and packing items the file states.
- One review sheet lists everything by page, each line ticked, and a line the trip already has starts unticked.
- Privacy, decided 2026-12-22: still removed before sending are the greeting with the traveller's name, bank, UPI and
  account lines, the booking id, and who is travelling. Hotel and agent phone numbers, prices and the small print are
  now sent, because Contacts, Money and Prep are filled from them.
- The server keeps a booking reference, price, phone number or budget total only when it is written in the file.

## Requirements
- `POST /api/itinerary/read` (signed in) takes `{ text, startDay, endDay }` and returns `{ items, dayTitles, skipped }`.
- Errors: 503 `unavailable` (no key, or Gemini unreachable or unreadable), 429 `rate_limited` (a daily cap or Gemini's own
  429), 400 for a bad body. Messages are fit to show. The text is never logged.
- The answer also carries `bookings`, `contacts`, `todos`, `packing` and `budgetTotal` (see Scope).
- Each item: a short specific title ("Check-in at <hotel>", "Visit <place>"), an optional time, a place as
  "Name, Town" or none (then no map link), and a one sentence note. A day with leisure or a return to the hotel gets
  one "Return to <hotel>" item.
- The import sheet says plainly that text is sent to Gemini, and shows the server's message when a read fails.
- Config: `GEMINI_API_KEY` (optional), `GEMINI_MODEL` (default `gemini-3.5-flash-lite`; fixed names such as `gemini-2.5-flash` were retired for new keys, so check the model is still offered),
  `AI_READS_PER_USER_DAY`, `AI_READS_PER_DAY`. Without a key the import says it is not set up.

## Code area
`shared/itinerary-read.ts` (schemas, text cleaning, answer checks, prompt), `src/lib/itinerary-import-rules.ts`, `server/itinerary/read.ts`,
`server/routes/itinerary.ts`, `src/lib/itinerary-read.ts`, `src/components/itinerary-import.tsx`.

## Tests
`tests/itinerary-read.test.ts`: cleaning, answer checks, request schema. `tests/itinerary-import-rules.test.ts`: the rows to review and how a booking is saved. The call to Gemini itself is not unit tested.
