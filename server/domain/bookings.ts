import type { z } from 'zod'
import {
  bookingDetailsInput,
  bookingDoc,
  sanitizeTravellerIds,
  type AttachmentDoc,
  type AttachmentView,
  type BookingDoc,
  type BookingType,
  type BookingView,
  type createBookingInput,
  type patchBookingInput,
  type PlaceInput,
} from '../../shared/schema/index.js'
import { istClockOf, istMoment } from '../../shared/time.js'
import { ApiError } from '../errors.js'

/**
 * Pure booking rules for spec 0007: no database. server/bookings/bookings.ts
 * reads and writes through tripScope and calls these.
 */

type CreateParsed = z.output<typeof createBookingInput>
type PatchParsed = z.output<typeof patchBookingInput>

export function toAttachmentView(doc: AttachmentDoc): AttachmentView {
  return {
    id: doc._id,
    bookingId: doc.parent.kind === 'booking' ? doc.parent.id : '',
    fileName: doc.fileName,
    contentType: doc.contentType,
    size: doc.size,
    createdAt: doc.createdAt,
    createdBy: doc.createdBy,
  }
}

/** The group's view of a booking: every field, its India clock times for the form, its files. */
export function toBookingView(doc: BookingDoc, attachments: readonly AttachmentDoc[] = []): BookingView {
  const { _id, ...rest } = doc
  return {
    ...rest,
    id: _id,
    startTime: doc.startAt ? istClockOf(doc.startAt) : null,
    endTime: doc.endAt ? istClockOf(doc.endAt) : null,
    attachments: attachments.map(toAttachmentView),
  } as BookingView
}

/** Schema issue paths mapped to the sheet's field names, so errors land next to the right field. */
const FIELD_FOR: Record<string, string> = { startAt: 'startTime', endAt: 'endTime' }

function invalid(doc: BookingDoc): never {
  const parsed = bookingDoc.safeParse(doc)
  const fields: Record<string, string> = {}
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const head = String(issue.path[0] ?? '_')
    const key =
      head === 'details' || head === 'from' || head === 'to' ? issue.path.join('.') : (FIELD_FOR[head] ?? head)
    fields[key] ??= issue.message
  }
  const first = Object.values(fields)[0] ?? 'The booking is not valid'
  throw new ApiError('validation_error', first, fields)
}

/** Checks a booking against spec 0002's document schema after every write. */
export function checkBooking(doc: BookingDoc): BookingDoc {
  if (!bookingDoc.safeParse(doc).success) invalid(doc)
  return doc
}

const placeOf = (p: PlaceInput | null | undefined): BookingDoc['from'] =>
  p
    ? { name: p.name, ...(p.address ? { address: p.address } : {}), ...(p.mapsUrl ? { mapsUrl: p.mapsUrl } : {}) }
    : null

const textOrNull = (s: string | null | undefined) => (s?.trim() ? s.trim() : null)

/** Parses details for a type and drops empty values, so only filled fields are stored. */
export function cleanDetails(type: BookingType, raw: unknown): BookingDoc['details'] {
  const parsed = bookingDetailsInput[type].safeParse(raw ?? {})
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) fields[['details', ...issue.path].join('.')] ??= issue.message
    throw new ApiError('validation_error', parsed.error.issues[0]?.message ?? 'Check the details', fields)
  }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(parsed.data)) {
    if (typeof v === 'string' ? v.trim() !== '' : v !== undefined) out[k] = v
  }
  return out as BookingDoc['details']
}

interface Members {
  _id: string
  members: readonly { userId: string }[]
}

const memberIds = (trip: Members) => trip.members.map((m) => m.userId)

/**
 * A new booking from the create body (AC-3, AC-4, AC-5). Times are India
 * clock times composed on the start and end day; travellers default to every
 * current member and keep only current members.
 */
export function newBookingDoc(input: CreateParsed, trip: Members, userId: string, now: string): BookingDoc {
  const startTime = input.startTime ?? null
  const endTime = input.endTime ?? null
  const endDay = input.endDay ?? null
  const doc = {
    _id: input.id,
    tripId: trip._id,
    type: input.type,
    title: input.title,
    provider: textOrNull(input.provider),
    reference: textOrNull(input.reference),
    startDay: input.startDay,
    endDay,
    startAt: startTime ? istMoment(input.startDay, startTime) : null,
    endAt: endTime ? istMoment(endDay ?? input.startDay, endTime) : null,
    from: placeOf(input.from),
    to: placeOf(input.to),
    seat: textOrNull(input.seat),
    price: input.price ?? null,
    notes: input.notes ?? '',
    travellerIds: sanitizeTravellerIds(input.travellerIds ?? memberIds(trip), memberIds(trip)),
    travelMinutes: input.travelMinutes ?? null,
    details: cleanDetails(input.type, input.details),
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  } as BookingDoc
  return checkBooking(doc)
}

/**
 * Applies a patch (AC-6). The type never changes. Changing only a day keeps
 * its India clock time: the start time moves with the start day, the end time
 * with the end day (or the start day for a one day booking).
 */
export function applyBookingPatch(
  old: BookingDoc,
  patch: PatchParsed,
  trip: Members,
  userId: string,
  now: string,
): BookingDoc {
  const has = <K extends keyof PatchParsed>(k: K) => patch[k] !== undefined
  const next = { ...old, updatedAt: now, updatedBy: userId } as BookingDoc

  if (has('title')) next.title = patch.title!
  if (has('provider')) next.provider = textOrNull(patch.provider)
  if (has('reference')) next.reference = textOrNull(patch.reference)
  if (has('from')) next.from = placeOf(patch.from)
  if (has('to')) next.to = placeOf(patch.to)
  if (has('seat')) next.seat = textOrNull(patch.seat)
  if (has('price')) next.price = patch.price!
  if (has('notes')) next.notes = patch.notes!
  if (has('travellerIds')) next.travellerIds = sanitizeTravellerIds(patch.travellerIds!, memberIds(trip))
  if (has('travelMinutes')) next.travelMinutes = patch.travelMinutes!
  if (has('details')) next.details = cleanDetails(old.type, patch.details)

  next.startDay = has('startDay') ? patch.startDay! : old.startDay
  next.endDay = has('endDay') ? patch.endDay! : old.endDay
  const startClock = has('startTime') ? patch.startTime! : old.startAt ? istClockOf(old.startAt) : null
  const endClock = has('endTime') ? patch.endTime! : old.endAt ? istClockOf(old.endAt) : null
  next.startAt = startClock ? istMoment(next.startDay, startClock) : null
  next.endAt = endClock ? istMoment(next.endDay ?? next.startDay, endClock) : null

  return checkBooking(next)
}

/** The top level fields that differ, for a per field `$set` (spec 0002). */
export function changedBookingFields(before: BookingDoc, after: BookingDoc): Partial<BookingDoc> {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(after) as (keyof BookingDoc)[]) {
    if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) out[k] = after[k]
  }
  return out as Partial<BookingDoc>
}
