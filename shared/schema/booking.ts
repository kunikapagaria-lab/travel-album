import { z } from 'zod'
import { money } from '../money.js'
import { authorship, CAPS, day, moment, place, requiredText, text, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import { checkSpan } from './span.js'
import { travelMinutes } from './travel.js'

export const BOOKING_TYPES = ['flight', 'train', 'bus', 'hotel', 'car_rental', 'event', 'other'] as const
export const bookingType = z.enum(BOOKING_TYPES)
export type BookingType = z.infer<typeof bookingType>

const short = text(CAPS.short).optional()

const base = {
  _id: uuid,
  tripId: uuid,
  title: requiredText(CAPS.name),
  provider: text(CAPS.short).nullable(),
  reference: text(CAPS.short).nullable(),
  startDay: day,
  endDay: day.nullable(),
  startAt: moment.nullable(),
  endAt: moment.nullable(),
  from: place.nullable(),
  to: place.nullable(),
  seat: text(CAPS.short).nullable(),
  price: money.nullable(),
  notes: text(CAPS.notes),
  travellerIds: z.array(userId).min(1),
  /** Minutes to get there, for the leave by reminder (spec 0012). Missing on old documents reads as null. */
  travelMinutes: travelMinutes.nullable().default(null),
  ...authorship,
}

/** Per type fields (spec 0002). Hotel: check in/out are startAt/endAt, the hotel is `from`. Car: pickup `from`, drop off `to`. */
const details = {
  flight: z.object({
    airline: short,
    flightNumber: short,
    fromTerminal: short,
    toTerminal: short,
    gate: short,
    cabinClass: short,
  }),
  train: z.object({ trainNumber: short, trainName: short, coach: short, travelClass: short }),
  bus: z.object({ operator: short, busNumber: short, boardingPoint: short }),
  hotel: z.object({ roomType: short, guests: z.number().int().min(1).max(20).optional() }),
  car_rental: z.object({ company: short, carModel: short }),
  event: z.object({ venue: short, section: short, row: short }),
  other: z.object({}),
}

export const bookingDoc = z
  .discriminatedUnion('type', [
    z.object({ ...base, type: z.literal('flight'), details: details.flight }),
    z.object({ ...base, type: z.literal('train'), details: details.train }),
    z.object({ ...base, type: z.literal('bus'), details: details.bus }),
    z.object({ ...base, type: z.literal('hotel'), details: details.hotel }),
    z.object({ ...base, type: z.literal('car_rental'), details: details.car_rental }),
    z.object({ ...base, type: z.literal('event'), details: details.event }),
    z.object({ ...base, type: z.literal('other'), details: details.other }),
  ])
  .superRefine(checkSpan)
export type BookingDoc = z.infer<typeof bookingDoc>

export const bookingPrivacy = {
  _id: 'group',
  tripId: 'group',
  type: 'public',
  title: 'group',
  provider: 'group',
  reference: 'group',
  startDay: 'public',
  endDay: 'public',
  startAt: 'public',
  endAt: 'public',
  from: { name: 'public', '*': 'group' },
  to: { name: 'public', '*': 'group' },
  seat: 'group',
  price: 'group',
  notes: 'group',
  travellerIds: 'group',
  travelMinutes: 'group',
  details: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<BookingDoc>

/**
 * Keeps only current members in travellerIds; an empty result becomes all
 * current members. Non members are dropped silently, not rejected, so a
 * replayed offline edit never gets stuck (spec 0002).
 */
export function sanitizeTravellerIds(ids: readonly string[], memberIds: readonly string[]): string[] {
  const current = new Set(memberIds)
  const kept = [...new Set(ids)].filter((id) => current.has(id))
  return kept.length > 0 ? kept : [...memberIds]
}
