import { z } from 'zod'
import { normalizePhone } from './phone.js'

/**
 * Reading an itinerary with Gemini (spec 0026). Pure helpers shared by the app and the API:
 * what is sent (`redactItineraryText`), the shapes, and `checkReading`, which keeps only what the PDF supports.
 */

export const MAX_READ_CHARS = 60_000
export const MAX_ITEMS = 400

const dayText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const readItineraryInput = z.object({
  /** The PDF's text (already cleaned of personal lines on the phone, and again on the server). */
  text: z.string().min(20, 'There is no text to read').max(MAX_READ_CHARS, 'That itinerary is too long to read'),
  startDay: dayText,
  endDay: dayText,
})
export type ReadItineraryInput = z.infer<typeof readItineraryInput>

/** One plan item found in an itinerary. */
export interface ItineraryItem {
  day: string
  startTime: string | null
  endTime: string | null
  title: string
  notes: string
  /** "Name, Town" to find on a map; null when the line names no place (no map link). */
  place: string | null
}

export const READ_BOOKING_TYPES = ['hotel', 'flight', 'train', 'bus', 'car_rental', 'other'] as const
export type ReadBookingType = (typeof READ_BOOKING_TYPES)[number]
export const READ_CONTACT_ROLES = ['driver', 'hotel', 'guide', 'emergency', 'other'] as const
export type ReadContactRole = (typeof READ_CONTACT_ROLES)[number]

/** Which detail fields each booking type has, so the reader's extras are kept only where the Tickets page has a place for them. */
export const READ_DETAIL_KEYS: Record<ReadBookingType, readonly string[]> = {
  hotel: ['roomType', 'guests'],
  flight: ['airline', 'flightNumber', 'fromTerminal', 'toTerminal', 'cabinClass'],
  train: ['trainNumber', 'trainName', 'coach', 'travelClass'],
  bus: ['operator', 'busNumber', 'boardingPoint'],
  car_rental: ['company', 'carModel'],
  other: [],
}

/** A booking for the Tickets page: a hotel stay, a transfer, a flight. */
export interface ReadBooking {
  type: ReadBookingType
  title: string
  startDay: string
  endDay: string | null
  startTime: string | null
  endTime: string | null
  provider: string | null
  reference: string | null
  /** A hotel's own name and town ("Pine View Resort, Hillton"), or null. */
  place: string | null
  /** For a transfer, flight or train: where from and to. */
  from: string | null
  to: string | null
  /** The price for this booking, as "12500.00", or null. */
  price: string | null
  notes: string
  details: Record<string, string | number>
}

export interface ReadContact {
  name: string
  role: ReadContactRole
  /** In E.164, like "+919876543210". */
  phone: string
  notes: string
  /** The title of the booking this person belongs to, if one was read. */
  bookingTitle: string | null
}

export interface ReadPackingItem {
  text: string
  section: string | null
}

export interface ItineraryReading {
  items: ItineraryItem[]
  bookings: ReadBooking[]
  contacts: ReadContact[]
  /** Things to do before the trip, for the Prep page. */
  todos: string[]
  /** Things to pack, for the Prep page. */
  packing: ReadPackingItem[]
  /** The package or trip total as "142500.00", for the budget. */
  budgetTotal: string | null
  /** A day's route or theme ("Port Blair to Havelock"), by day. */
  dayTitles: Record<string, string>
  /** Items the file put on days outside the trip. */
  skipped: number
}

// What the model is asked to return. Each field is forgiven when it is the wrong type, so one odd value never loses a day.
const clock = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable()
  .optional()
  .catch(null)
const str = z.string().nullable().optional().catch(null)
export const modelReply = z.object({
  days: z
    .array(
      z.object({
        day: z.string(),
        title: str,
        items: z.array(
          z.object({
            title: z.string(),
            startTime: clock,
            endTime: clock,
            place: str,
            notes: z.string().optional().catch(''),
          }),
        ),
      }),
    )
    .catch([]),
  bookings: z
    .array(
      z.object({
        type: z.string(),
        title: z.string(),
        startDay: z.string(),
        endDay: str,
        startTime: clock,
        endTime: clock,
        provider: str,
        reference: str,
        place: str,
        from: str,
        to: str,
        price: z.union([z.string(), z.number()]).nullable().optional().catch(null),
        notes: z.string().optional().catch(''),
        details: z
          .record(z.string(), z.union([z.string(), z.number()]))
          .optional()
          .catch({}),
      }),
    )
    .optional()
    .catch([]),
  contacts: z
    .array(
      z.object({
        name: z.string(),
        role: z.string().optional().catch('other'),
        phone: z.string(),
        notes: z.string().optional().catch(''),
        bookingTitle: str,
      }),
    )
    .optional()
    .catch([]),
  todos: z.array(z.string()).optional().catch([]),
  packing: z
    .array(z.object({ text: z.string(), section: str }))
    .optional()
    .catch([]),
  budgetTotal: z.union([z.string(), z.number()]).nullable().optional().catch(null),
})
export type ModelReply = z.infer<typeof modelReply>

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim()

/**
 * Lines that are about the traveller or how they pay, never sent: the greeting with their name, bank and UPI
 * details, the booking id, and who is travelling. Business details (hotel and agent phone numbers, prices) are
 * kept, because the Tickets, Contacts and Money pages are filled from them (spec 0026).
 */
const PRIVATE: RegExp[] = [
  /^(?:dear|hi|hello|greetings)\b/i, // "Dear Ms. Name"
  /\b(?:account|a\/c|ifsc|upi|bank|swift|iban|gstin|pan)\b/i,
  /\b(?:trip|booking) (?:id|ref\w*|no)\b/i, // a booking id
  /\b\d+\s*(?:adults?|child(?:ren)?|infants?)\b/i, // who is travelling
]

/** The text that is sent to Gemini: the traveller's own and payment lines removed. */
export function redactItineraryText(text: string): string {
  const kept: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line || PRIVATE.some((r) => r.test(line))) continue
    kept.push(line)
  }
  return kept.join('\n').slice(0, MAX_READ_CHARS)
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const clean = (s: string | null | undefined, max: number) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}
const MAX_BOOKINGS = 40
const MAX_CONTACTS = 20
const MAX_LIST = 40

/** "142500", 142500 or "1,42,500.5" as "142500.50"; null when it is not a positive amount. */
function moneyText(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const n = Number(String(v).replace(/[₹,\s]|rs\.?|inr/gi, ''))
  return Number.isFinite(n) && n > 0 && n < 1e9 ? n.toFixed(2) : null
}

/**
 * What the model said, kept only where the file supports it: a place, reference, phone number or amount counts
 * only when it is in the text, days outside the trip are counted and left out of the plan, times must make sense,
 * and lengths are capped. Pure, so the checks are tested without the model.
 */
export function checkReading(
  reply: ModelReply,
  sourceText: string,
  trip: { startDay: string; endDay: string },
): ItineraryReading {
  const haystack = fold(sourceText)
  const inText = (place: string) => {
    const name = fold(place.split(',')[0] ?? '')
    return name.length >= 3 && haystack.includes(name)
  }
  const numbers = sourceText.replace(/,/g, '')
  const digitsOnly = sourceText.replace(/\D/g, '')
  const amountInText = (amount: string) => numbers.includes(String(Math.trunc(Number(amount))))

  const items: ItineraryItem[] = []
  const dayTitles: Record<string, string> = {}
  let skipped = 0
  for (const d of [...reply.days].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!isDay(d.day)) continue
    if (d.day < trip.startDay || d.day > trip.endDay) {
      skipped += d.items.length
      continue
    }
    const title = clean(d.title, 80)
    if (title && !dayTitles[d.day]) dayTitles[d.day] = title
    for (const it of d.items) {
      const t = clean(it.title, 120)
      if (!t || items.length >= MAX_ITEMS) continue
      const startTime = it.startTime ?? null
      const endTime = startTime && it.endTime && it.endTime > startTime ? it.endTime : null
      const place = clean(it.place, 120)
      items.push({
        day: d.day,
        startTime,
        endTime,
        title: t,
        notes: clean(it.notes, 2000),
        place: place && inText(place) ? place : null,
      })
    }
  }

  const bookings: ReadBooking[] = []
  for (const b of reply.bookings ?? []) {
    const title = clean(b.title, 120)
    if (!title || !isDay(b.startDay) || bookings.length >= MAX_BOOKINGS) continue
    const type = (READ_BOOKING_TYPES as readonly string[]).includes(b.type) ? (b.type as ReadBookingType) : 'other'
    const startTime = b.startTime ?? null
    const endDay = b.endDay && isDay(b.endDay) && b.endDay > b.startDay ? b.endDay : null
    const endTime = startTime && b.endTime && (endDay || b.endTime > startTime) ? b.endTime : null
    const price = moneyText(b.price)
    const details: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(b.details ?? {})) {
      if (!READ_DETAIL_KEYS[type].includes(k)) continue
      if (k === 'guests') {
        const n = Math.trunc(Number(v))
        if (n >= 1 && n <= 20) details[k] = n
      } else if (clean(String(v), 60)) details[k] = clean(String(v), 60)
    }
    const place = clean(b.place, 120)
    const from = clean(b.from, 120)
    const to = clean(b.to, 120)
    const reference = clean(b.reference, 60)
    bookings.push({
      type,
      title,
      startDay: b.startDay,
      endDay,
      startTime,
      endTime,
      provider: clean(b.provider, 80) || null,
      reference: reference && haystack.includes(fold(reference)) ? reference : null,
      place: place && inText(place) ? place : null,
      from: from && inText(from) ? from : null,
      to: to && inText(to) ? to : null,
      price: price && amountInText(price) ? price : null,
      notes: clean(b.notes, 2000),
      details,
    })
  }

  const contacts: ReadContact[] = []
  const seenPhones = new Set<string>()
  for (const c of reply.contacts ?? []) {
    const name = clean(c.name, 120)
    const phone = normalizePhone(c.phone)
    if (!name || !phone || seenPhones.has(phone) || contacts.length >= MAX_CONTACTS) continue
    // The number must be written in the file (digits only, so "+91-88262 68234" and "8826268234" match).
    if (!digitsOnly.includes(phone.replace(/\D/g, '').slice(-10))) continue
    seenPhones.add(phone)
    contacts.push({
      name,
      role: (READ_CONTACT_ROLES as readonly string[]).includes(c.role ?? '') ? (c.role as ReadContactRole) : 'other',
      phone,
      notes: clean(c.notes, 2000),
      bookingTitle: clean(c.bookingTitle, 120) || null,
    })
  }

  const unique = (list: string[]) => {
    const seen = new Set<string>()
    return list
      .map((t) => clean(t, 120))
      .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
      .slice(0, MAX_LIST)
  }
  const todos = unique(reply.todos ?? [])
  const seenPack = new Set<string>()
  const packing: ReadPackingItem[] = []
  for (const p of reply.packing ?? []) {
    const text = clean(p.text, 120)
    if (!text || seenPack.has(text.toLowerCase()) || packing.length >= MAX_LIST) continue
    seenPack.add(text.toLowerCase())
    packing.push({ text, section: clean(p.section, 40) || null })
  }
  const total = moneyText(reply.budgetTotal)
  return {
    items,
    dayTitles,
    skipped,
    bookings,
    contacts,
    todos,
    packing,
    budgetTotal: total && amountInText(total) ? total : null,
  }
}

/** The instructions sent with the text. The trip's dates let "Day 3" become a date. */
export function itineraryPrompt(trip: { startDay: string; endDay: string }, text: string): string {
  return `You read a travel agent's itinerary text and fill in a trip: the day by day plan, the bookings, the contacts, the budget, and the to do and packing lists. Reply with JSON only, in this shape:
{"days":[{"day":"YYYY-MM-DD","title":string|null,"items":[{"title":string,"startTime":"HH:MM"|null,"endTime":"HH:MM"|null,"place":string|null,"notes":string}]}],
"bookings":[{"type":"hotel"|"flight"|"train"|"bus"|"car_rental"|"other","title":string,"startDay":"YYYY-MM-DD","endDay":"YYYY-MM-DD"|null,"startTime":"HH:MM"|null,"endTime":"HH:MM"|null,"provider":string|null,"reference":string|null,"place":string|null,"from":string|null,"to":string|null,"price":number|null,"notes":string,"details":{}}],
"contacts":[{"name":string,"role":"driver"|"hotel"|"guide"|"emergency"|"other","phone":string,"notes":string,"bookingTitle":string|null}],
"todos":[string],
"packing":[{"text":string,"section":string|null}],
"budgetTotal":number|null}

The trip runs from ${trip.startDay} to ${trip.endDay}. "Day 1" is ${trip.startDay}, "Day 2" the next day, and so on. Use the dates written in the text when it gives them.

Rules for everything:
- Use only what the text says. Never invent a hotel, place, time, number, price or fact. Use null or an empty list when the text does not say.

Rules for "days" (the plan):
- The text has a section listing the hotels. Each entry has the hotel's own name (like "Pine View Resort"), a town, and how many nights or from which date. A stay is often written as lines in this order: the nights ("1st 2nd Nights at"), the town, "Check-in on <date>", then the hotel's name. The hotel's name is the last of those lines, not the town. Work out which hotel covers each night. Wherever the day text says "the hotel", "the resort", "check in" or "overnight stay", write that hotel's own name. A town is never a hotel's name: write "Check-in at Pine View Resort", never "Check-in at Hillton".
- Write each item as a short, specific title. Examples: "Check-in at <hotel name>", "Check-out from <hotel name>", "Visit <place>", "Cruise to <island>", "Dinner and overnight stay at <hotel name>".
- "place" is the real name of a named place or hotel, then a comma and its town or island, like "Silver Sand Beach Resort, Havelock". Use null when no name is given (for example "a local beach" or "a scenic drive"). Never guess a name.
- A line that names several places becomes one item per place.
- Meals at the hotel are items too: "Breakfast at <hotel name>".
- Leave out filler that names no place. When a day has leisure or free time, or returns to the hotel, write one "Return to <hotel name>" item for it, with the hotel as the place.
- When a day starts or ends in another town, say where from and to in the item or the day title ("Delhi to Chakrata").
- "title" for a day is its route, like "Port Blair to Havelock". "notes" is one short sentence of the text's detail, or "".
- Times are 24 hour HH:MM in India time, or null. Keep the order of the day. Leave prices, policies and phone numbers out of the plan; they belong in the other lists.

Rules for "bookings" (the Tickets page):
- One "hotel" booking per stay: "title" is the hotel's name, "startDay" the check-in date, "endDay" the check-out date (check-in plus the nights), "place" is "Hotel name, Town". Put the rooms and meal plan in "notes". In "details" use only "roomType" (like "Super Deluxe Room"); "2 Triple Sharing" means 2 rooms, so never turn a number of rooms into guests. Give "price" only when the text states that stay's own price.
- Use the text's own words for titles and names; do not add words it does not have.
- Transport used for the trip (like "1 Tempo, 12 seater") is one "car_rental" booking from the first day to the last, with "details": {"carModel": ...} or {"company": ...}. A flight, train or bus the text lists with a number or time is its own booking, with "from" and "to", and details such as "flightNumber" or "trainNumber".
- "reference" only when a booking or confirmation number is written for that booking. Never use the trip or quote number.

Rules for "contacts" (the Contacts page):
- Each phone number written in the text, with the person or company it belongs to. A hotel's own number has role "hotel" and "bookingTitle" set to that hotel's booking title. A driver is "driver". The travel agent or consultant is "other". Write the phone as in the text.

Rules for "todos" and "packing" (the Prep page):
- "todos" are things the traveller must do or arrange before or during the trip, from notes like "Things to keep in mind" or exclusions to budget for. Keep each short and plain, like "Carry a valid photo ID" or "Budget for lunches and entry fees (not included)". At most 15. Skip refund, cancellation and legal wording.
- "packing" lists things to bring that the text states, such as warm clothes for a cold place if it says so. Use an empty list when the text names none.

Rules for "budgetTotal": the whole trip's total price as a plain number with no commas or currency, or null. Never a per-person or per-night price.

Itinerary text:
"""
${text}
"""`
}
