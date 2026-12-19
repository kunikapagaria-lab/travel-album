import {
  createBookingInput,
  END_DAY_RULE,
  END_TIME_NEEDS_START,
  END_TIME_RULE,
  type BookingType,
  type BookingView,
  type CreateBookingInput,
  type PatchBookingInput,
  type PlaceInput,
  travelMinutesFromText,
} from '../../shared/schema/index.js'
import { formatDayLabel, formatTimeIst, isBookingPast, istMoment } from '../../shared/time.js'

/**
 * Pure helpers behind the Tickets tab and the booking sheets (spec 0007).
 * No aliases and no app imports, so tests can import them.
 */

/* Per type labels and fields (AC-3). */

export interface DetailField {
  key: string
  label: string
  /** `count` is a whole number (hotel guests). */
  kind: 'text' | 'count'
  placeholder?: string
}

export interface BookingTypeConfig {
  /** "Flight" */
  label: string
  /** The start and end groups in the form and the details: "Departs", "Check in", "Pickup". */
  startLabel: string
  endLabel: string
  /** null hides the place (an event has its venue instead). */
  fromLabel: string | null
  toLabel: string | null
  /** Hotels ask for an address and a maps link, so the hotel opens in Maps. */
  fromIsAddress: boolean
  seatLabel: string
  titlePlaceholder: string
  details: readonly DetailField[]
}

export const BOOKING_TYPE_CONFIG: Record<BookingType, BookingTypeConfig> = {
  flight: {
    label: 'Flight',
    startLabel: 'Departs',
    endLabel: 'Arrives',
    fromLabel: 'From',
    toLabel: 'To',
    fromIsAddress: false,
    seatLabel: 'Seat',
    titlePlaceholder: 'IndiGo 6E 2134',
    details: [
      { key: 'airline', label: 'Airline', kind: 'text', placeholder: 'IndiGo' },
      { key: 'flightNumber', label: 'Flight number', kind: 'text', placeholder: '6E 2134' },
      { key: 'fromTerminal', label: 'Departure terminal', kind: 'text', placeholder: 'T1' },
      { key: 'toTerminal', label: 'Arrival terminal', kind: 'text' },
      { key: 'gate', label: 'Gate', kind: 'text' },
      { key: 'cabinClass', label: 'Class', kind: 'text', placeholder: 'Economy' },
    ],
  },
  train: {
    label: 'Train',
    startLabel: 'Departs',
    endLabel: 'Arrives',
    fromLabel: 'From',
    toLabel: 'To',
    fromIsAddress: false,
    seatLabel: 'Seat or berth',
    titlePlaceholder: 'Mandovi Express',
    details: [
      { key: 'trainNumber', label: 'Train number', kind: 'text', placeholder: '10103' },
      { key: 'trainName', label: 'Train name', kind: 'text' },
      { key: 'coach', label: 'Coach', kind: 'text', placeholder: 'B2' },
      { key: 'travelClass', label: 'Class', kind: 'text', placeholder: '3A' },
    ],
  },
  bus: {
    label: 'Bus',
    startLabel: 'Departs',
    endLabel: 'Arrives',
    fromLabel: 'From',
    toLabel: 'To',
    fromIsAddress: false,
    seatLabel: 'Seat',
    titlePlaceholder: 'Bengaluru to Goa sleeper',
    details: [
      { key: 'operator', label: 'Operator', kind: 'text', placeholder: 'VRL Travels' },
      { key: 'busNumber', label: 'Bus number', kind: 'text' },
      { key: 'boardingPoint', label: 'Boarding point', kind: 'text' },
    ],
  },
  hotel: {
    label: 'Hotel',
    startLabel: 'Check in',
    endLabel: 'Check out',
    fromLabel: 'Hotel',
    toLabel: null,
    fromIsAddress: true,
    seatLabel: 'Room number',
    titlePlaceholder: 'Stay in Panaji',
    details: [
      { key: 'roomType', label: 'Room type', kind: 'text', placeholder: 'Deluxe double' },
      { key: 'guests', label: 'Guests', kind: 'count', placeholder: '2' },
    ],
  },
  car_rental: {
    label: 'Car rental',
    startLabel: 'Pickup',
    endLabel: 'Drop off',
    fromLabel: 'Pickup place',
    toLabel: 'Drop off place',
    fromIsAddress: false,
    seatLabel: 'Car number',
    titlePlaceholder: 'Zoomcar Swift',
    details: [
      { key: 'company', label: 'Company', kind: 'text', placeholder: 'Zoomcar' },
      { key: 'carModel', label: 'Car', kind: 'text', placeholder: 'Maruti Swift' },
    ],
  },
  event: {
    label: 'Event',
    startLabel: 'Starts',
    endLabel: 'Ends',
    fromLabel: null,
    toLabel: null,
    fromIsAddress: false,
    seatLabel: 'Seat',
    titlePlaceholder: 'Sunburn Festival',
    details: [
      { key: 'venue', label: 'Venue', kind: 'text', placeholder: 'Vagator Beach' },
      { key: 'section', label: 'Section', kind: 'text' },
      { key: 'row', label: 'Row', kind: 'text' },
    ],
  },
  other: {
    label: 'Other',
    startLabel: 'Starts',
    endLabel: 'Ends',
    fromLabel: 'From',
    toLabel: 'To',
    fromIsAddress: false,
    seatLabel: 'Seat',
    titlePlaceholder: 'Ferry to Divar Island',
    details: [],
  },
}

export const typeConfig = (type: BookingType) => BOOKING_TYPE_CONFIG[type]

/* Order and groups for the Tickets tab (AC-1, AC-2). */

/** The moment a booking sorts by: its start time, else noon India time on its start day. */
const sortMoment = (b: Pick<BookingView, 'startAt' | 'startDay'>) => b.startAt ?? istMoment(b.startDay, '12:00')

export function compareBookings(a: BookingView, b: BookingView): number {
  const ma = sortMoment(a)
  const mb = sortMoment(b)
  if (ma !== mb) return ma < mb ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export const isOutsideTrip = (b: Pick<BookingView, 'startDay'>, trip: { startDay: string; endDay: string }) =>
  b.startDay < trip.startDay || b.startDay > trip.endDay

export interface TicketGroups {
  /** The earliest booking that is not past (AC-1). */
  nextUp: BookingView | null
  later: BookingView[]
  outside: BookingView[]
  past: BookingView[]
  /** How many bookings the trip has before the Only mine filter. */
  total: number
}

/** Splits bookings into Next up, Later, Outside trip dates and Past, after the Only mine filter (AC-1, AC-2). */
export function groupBookings(
  list: readonly BookingView[],
  trip: { startDay: string; endDay: string },
  now: Date,
  onlyMineFor: string | null,
): TicketGroups {
  const shown = (onlyMineFor ? list.filter((b) => b.travellerIds.includes(onlyMineFor)) : [...list]).sort(
    compareBookings,
  )
  const groups: TicketGroups = { nextUp: null, later: [], outside: [], past: [], total: list.length }
  for (const b of shown) {
    if (isBookingPast(b, now)) groups.past.push(b)
    else if (!groups.nextUp) groups.nextUp = b
    else if (isOutsideTrip(b, trip)) groups.outside.push(b)
    else groups.later.push(b)
  }
  return groups
}

/** The device remembers Only mine per signed in person (AC-2). */
const onlyMineKey = (userId: string) => `tickets-only-mine:${userId}`

export function readOnlyMine(userId: string): boolean {
  try {
    return localStorage.getItem(onlyMineKey(userId)) === '1'
  } catch {
    return false
  }
}

export function writeOnlyMine(userId: string, on: boolean) {
  try {
    if (on) localStorage.setItem(onlyMineKey(userId), '1')
    else localStorage.removeItem(onlyMineKey(userId))
  } catch {
    // Storage blocked (private mode): the choice lasts until the page reloads.
  }
}

/* Display helpers. */

/** "Tue 4 Mar · 14:05" */
export function bookingWhen(b: Pick<BookingView, 'startDay' | 'startAt'>): string {
  return [formatDayLabel(b.startDay), b.startAt ? formatTimeIst(b.startAt) : null].filter(Boolean).join(' · ')
}

/** "Tue 4 Mar · 14:05" for the end, or null without an end day or time. */
export function bookingEndWhen(b: Pick<BookingView, 'startDay' | 'endDay' | 'endAt'>): string | null {
  if (!b.endDay && !b.endAt) return null
  return [formatDayLabel(b.endDay ?? b.startDay), b.endAt ? formatTimeIst(b.endAt) : null].filter(Boolean).join(' · ')
}

/** The single place a hotel or event card shows instead of from and to. */
export function bookingVenue(b: BookingView): string | undefined {
  if (b.type === 'hotel') return b.from?.name
  if (b.type === 'event') return b.details.venue || undefined
  return undefined
}

/** Seat and the type's filled detail fields with their labels, for the ticket card (AC-6). */
export function ticketFields(b: BookingView): { label: string; value: string }[] {
  const config = typeConfig(b.type)
  const out: { label: string; value: string }[] = []
  if (b.seat) out.push({ label: config.seatLabel, value: b.seat })
  const details = b.details as Record<string, string | number | undefined>
  for (const f of config.details) {
    // The venue is the card's headline for an event.
    if (b.type === 'event' && f.key === 'venue') continue
    const v = details[f.key]
    if (v !== undefined && v !== '') out.push({ label: f.label, value: String(v) })
  }
  return out
}

/** Names of the travellers still in the trip; ids no longer in the trip are not shown. */
export function travellerNames(
  b: Pick<BookingView, 'travellerIds'>,
  members: readonly { userId: string; name: string }[],
): string[] {
  return b.travellerIds.flatMap((id) => members.find((m) => m.userId === id)?.name ?? [])
}

/* The booking sheet's form. Every value is a string while typing; empty means not set. */

export interface BookingFormValues {
  type: BookingType
  title: string
  provider: string
  reference: string
  startDay: string
  startTime: string
  endDay: string
  endTime: string
  fromName: string
  fromAddress: string
  fromMapsUrl: string
  toName: string
  toAddress: string
  toMapsUrl: string
  seat: string
  price: string
  notes: string
  travellerIds: string[]
  /** Minutes to get there, for the leave by reminder (spec 0012, AC-12). */
  travelMinutes: string
  details: Record<string, string>
}

/** A new booking of a type: everyone travels, it starts on the given day (AC-3, AC-5). */
export function emptyBookingForm(type: BookingType, startDay: string, memberIds: readonly string[]): BookingFormValues {
  return {
    type,
    title: '',
    provider: '',
    reference: '',
    startDay,
    startTime: '',
    endDay: '',
    endTime: '',
    fromName: '',
    fromAddress: '',
    fromMapsUrl: '',
    toName: '',
    toAddress: '',
    toMapsUrl: '',
    seat: '',
    price: '',
    notes: '',
    travellerIds: [...memberIds],
    travelMinutes: '',
    details: {},
  }
}

export function formFromBooking(b: BookingView): BookingFormValues {
  const details: Record<string, string> = {}
  for (const [k, v] of Object.entries(b.details)) if (v !== undefined) details[k] = String(v)
  return {
    type: b.type,
    title: b.title,
    provider: b.provider ?? '',
    reference: b.reference ?? '',
    startDay: b.startDay,
    startTime: b.startTime ?? '',
    endDay: b.endDay ?? '',
    endTime: b.endTime ?? '',
    fromName: b.from?.name ?? '',
    fromAddress: b.from?.address ?? '',
    fromMapsUrl: b.from?.mapsUrl ?? '',
    toName: b.to?.name ?? '',
    toAddress: b.to?.address ?? '',
    toMapsUrl: b.to?.mapsUrl ?? '',
    seat: b.seat ?? '',
    price: b.price ?? '',
    notes: b.notes,
    travellerIds: [...b.travellerIds],
    travelMinutes: b.travelMinutes === null || b.travelMinutes === undefined ? '' : String(b.travelMinutes),
    details,
  }
}

/** "Goa to Mumbai" when the title is left empty and both places are named (AC-4). */
export function routeTitle(v: Pick<BookingFormValues, 'type' | 'title' | 'fromName' | 'toName'>): string | null {
  const config = typeConfig(v.type)
  if (v.title.trim() || !config.fromLabel || !config.toLabel) return null
  const from = v.fromName.trim()
  const to = v.toName.trim()
  return from && to ? `${from} to ${to}` : null
}

/** The values with an empty title filled from the route, before saving. */
export function withRouteTitle(v: BookingFormValues): BookingFormValues {
  const title = routeTitle(v)
  return title ? { ...v, title } : v
}

function placeFrom(name: string, address: string, mapsUrl: string): PlaceInput | null {
  if (!name.trim() && !address.trim() && !mapsUrl.trim()) return null
  return { name, ...(address.trim() ? { address } : {}), ...(mapsUrl.trim() ? { mapsUrl } : {}) }
}

function detailsFrom(v: BookingFormValues): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const f of typeConfig(v.type).details) {
    const raw = v.details[f.key]?.trim() ?? ''
    if (!raw) continue
    out[f.key] = f.kind === 'count' ? (/^\d+$/.test(raw) ? Number(raw) : Number.NaN) : raw
  }
  return out
}

type BookingFields = Required<Omit<PatchBookingInput, 'details'>> & { details: Record<string, string | number> }

/** The form as API fields. A place with only an address keeps an empty name, so the schema asks for one. */
export function bookingFieldsFromForm(v: BookingFormValues): BookingFields {
  const config = typeConfig(v.type)
  const text = (s: string) => (s.trim() ? s.trim() : null)
  return {
    title: v.title,
    provider: text(v.provider),
    reference: text(v.reference),
    startDay: v.startDay,
    endDay: v.endDay || null,
    startTime: v.startTime || null,
    endTime: v.endTime || null,
    from: config.fromLabel ? placeFrom(v.fromName, v.fromAddress, v.fromMapsUrl) : null,
    to: config.toLabel ? placeFrom(v.toName, v.toAddress, v.toMapsUrl) : null,
    seat: text(v.seat),
    price: v.price.trim() ? v.price.trim() : null,
    notes: v.notes,
    travellerIds: v.travellerIds,
    travelMinutes: travelMinutesFromText(v.travelMinutes),
    details: detailsFrom(v),
  }
}

/** The create body for a new booking (AC-3). */
export function createBody(id: string, v: BookingFormValues): CreateBookingInput {
  return { id, type: v.type, ...bookingFieldsFromForm(v) } as CreateBookingInput
}

/** Only the fields that changed since the sheet opened (AC-6). Details go as a whole when any changed. */
export function changedBookingFormFields(before: BookingFormValues, after: BookingFormValues): PatchBookingInput {
  const a = bookingFieldsFromForm(before)
  const b = bookingFieldsFromForm(after)
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(b) as (keyof BookingFields)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k]
  }
  // A price typed as "1500" for a stored "1500.00" is not a change.
  if ('price' in out && a.price && b.price && Number(a.price) === Number(b.price)) delete out.price
  if ('travellerIds' in out && [...a.travellerIds].sort().join() === [...b.travellerIds].sort().join())
    delete out.travellerIds
  return out as PatchBookingInput
}

/** Server field errors keyed for the sheet. */
export function bookingFieldErrors(fields: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields ?? {})) {
    const key = k === 'startAt' ? 'startTime' : k === 'endAt' ? 'endTime' : k
    out[key] ??= v
  }
  return out
}

const CHECK_ID = '00000000-0000-4000-8000-000000000000'

/** Checks the form with the same schema the server uses. Returns errors by field, empty when fine (AC-4, AC-5). */
export function checkBookingForm(v: BookingFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!v.startDay) errors.startDay = 'Pick the start day'
  const parsed = createBookingInput.safeParse(createBody(CHECK_ID, v))
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[issue.path.join('.') || '_'] ??= issue.message
  }
  if (errors.startDay?.startsWith('must be')) errors.startDay = 'Pick the start day'
  if (errors.endDay?.startsWith('must be')) errors.endDay = 'Pick a real day'
  // Zod skips the two field rules while any field has an error; check them too, so every error shows at once.
  const t = {
    startDay: v.startDay || null,
    endDay: v.endDay || null,
    startTime: v.startTime || null,
    endTime: v.endTime || null,
  }
  if (t.startDay && t.endDay && t.endDay <= t.startDay) errors.endDay ??= END_DAY_RULE
  if (t.endTime && !t.startTime) errors.endTime ??= END_TIME_NEEDS_START
  if (!t.endDay && t.startTime && t.endTime && t.endTime < t.startTime) errors.endTime ??= END_TIME_RULE
  return errors
}
