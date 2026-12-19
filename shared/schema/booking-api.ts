import { z } from 'zod'
import { LIMITS } from '../limits.js'
import { moneyInput } from '../money.js'
import { CAPS, day, userId, uuid } from '../primitives.js'
import { ATTACHMENT_TYPES, type AttachmentDoc } from './attachment.js'
import type { BookingDoc, BookingType } from './booking.js'
import { clockTime, placeInput } from './item-api.js'
import { travelMinutes } from './travel.js'

/**
 * Request bodies and response shapes for the bookings API (spec 0007).
 * The booking sheet checks the same schemas before it sends.
 */

export const bookingTitle = z
  .string()
  .trim()
  .min(1, 'Give it a title')
  .max(CAPS.name, `Keep the title under ${CAPS.name} characters`)

/** A short text field (booking reference, seat, terminal). Empty means not set. */
const shortText = z.string().trim().max(CAPS.short, `Keep it under ${CAPS.short} characters`)

/** Per type detail fields (spec 0002), as people type them. */
export const bookingDetailsInput = {
  flight: z.object({
    airline: shortText.optional(),
    flightNumber: shortText.optional(),
    fromTerminal: shortText.optional(),
    toTerminal: shortText.optional(),
    gate: shortText.optional(),
    cabinClass: shortText.optional(),
  }),
  train: z.object({
    trainNumber: shortText.optional(),
    trainName: shortText.optional(),
    coach: shortText.optional(),
    travelClass: shortText.optional(),
  }),
  bus: z.object({
    operator: shortText.optional(),
    busNumber: shortText.optional(),
    boardingPoint: shortText.optional(),
  }),
  hotel: z.object({
    roomType: shortText.optional(),
    guests: z
      .number({ message: 'Guests must be a whole number' })
      .int('Guests must be a whole number')
      .min(1, 'At least 1 guest')
      .max(20, 'Up to 20 guests')
      .optional(),
  }),
  car_rental: z.object({ company: shortText.optional(), carModel: shortText.optional() }),
  event: z.object({ venue: shortText.optional(), section: shortText.optional(), row: shortText.optional() }),
  other: z.object({}),
} as const satisfies Record<BookingType, z.ZodType>

/** Every common field the booking sheet edits. `null` clears a field. */
const commonShape = {
  title: bookingTitle,
  provider: shortText.nullable(),
  reference: shortText.nullable(),
  /** May fall outside the trip dates (AC-4). */
  startDay: day,
  /** Last day of a booking over several days; null means one day. */
  endDay: day.nullable(),
  startTime: clockTime.nullable(),
  endTime: clockTime.nullable(),
  from: placeInput.nullable(),
  to: placeInput.nullable(),
  seat: shortText.nullable(),
  price: moneyInput.nullable(),
  notes: z.string().max(CAPS.notes, `Keep notes under ${CAPS.notes} characters`),
  travellerIds: z.array(userId).min(1, 'Pick at least one traveller').max(LIMITS.members),
  /** Minutes to get there, for the leave by reminder (spec 0012, AC-12). */
  travelMinutes: travelMinutes.nullable(),
}

interface Times {
  startDay?: string | null
  endDay?: string | null
  startTime?: string | null
  endTime?: string | null
}

export const END_DAY_RULE = 'The end day must be after the start day'
export const END_TIME_NEEDS_START = 'Add a start time before an end time'
export const END_TIME_RULE = "The end time can't be before the start time"

/**
 * Day and time rules that need two fields (AC-4), on a whole booking: the end
 * day comes after the start day; an end time needs a start time and, on the
 * same day, is not before it.
 */
export function checkBookingTimes(t: Times, ctx: z.RefinementCtx): void {
  if (t.startDay && t.endDay && t.endDay <= t.startDay) {
    ctx.addIssue({ code: 'custom', path: ['endDay'], message: END_DAY_RULE })
  }
  if (t.endTime && !t.startTime) {
    ctx.addIssue({ code: 'custom', path: ['endTime'], message: END_TIME_NEEDS_START })
  }
  if (!t.endDay && t.startTime && t.endTime && t.endTime < t.startTime) {
    ctx.addIssue({ code: 'custom', path: ['endTime'], message: END_TIME_RULE })
  }
}

/** The same rules on a patch, only where both fields are in it. The server checks the merged booking again. */
function checkPatchTimes(t: Times, ctx: z.RefinementCtx): void {
  if (t.startDay && t.endDay && t.endDay <= t.startDay) {
    ctx.addIssue({ code: 'custom', path: ['endDay'], message: END_DAY_RULE })
  }
  if (t.endTime && t.startTime === null) {
    ctx.addIssue({ code: 'custom', path: ['endTime'], message: END_TIME_NEEDS_START })
  }
}

const createCommon = {
  id: uuid,
  title: commonShape.title,
  startDay: commonShape.startDay,
  provider: commonShape.provider.optional(),
  reference: commonShape.reference.optional(),
  endDay: commonShape.endDay.optional(),
  startTime: commonShape.startTime.optional(),
  endTime: commonShape.endTime.optional(),
  from: commonShape.from.optional(),
  to: commonShape.to.optional(),
  seat: commonShape.seat.optional(),
  price: commonShape.price.optional(),
  notes: commonShape.notes.optional(),
  travellerIds: commonShape.travellerIds.optional(),
  travelMinutes: commonShape.travelMinutes.optional(),
}

const createVariant = <T extends BookingType>(type: T) =>
  z.object({ ...createCommon, type: z.literal(type), details: bookingDetailsInput[type].optional() })

/** A new booking: the type picks which detail fields it has (AC-3). */
export const createBookingInput = z
  .discriminatedUnion('type', [
    createVariant('flight'),
    createVariant('train'),
    createVariant('bus'),
    createVariant('hotel'),
    createVariant('car_rental'),
    createVariant('event'),
    createVariant('other'),
  ])
  .superRefine(checkBookingTimes)
export type CreateBookingInput = z.input<typeof createBookingInput>

/**
 * Only the changed fields (AC-6). The type never changes. `details` replaces
 * the whole details object and is checked against the booking's own type on
 * the server, since a patch does not carry the type.
 */
export const patchBookingInput = z
  .object({ ...commonShape, details: z.record(z.string(), z.unknown()) })
  .partial()
  .superRefine(checkPatchTimes)
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchBookingInput = z.input<typeof patchBookingInput>

export const attachmentType = z.enum(ATTACHMENT_TYPES, { message: 'Pick a PDF, JPEG, PNG, WebP or HEIC file' })

const uploadFields = {
  fileName: z
    .string()
    .trim()
    .min(1, 'The file needs a name')
    .max(CAPS.fileName, `Keep the file name under ${CAPS.fileName} characters`),
  contentType: attachmentType,
  size: z
    .number()
    .int()
    .min(1, 'The file is empty')
    .max(LIMITS.attachmentBytes, `Files can be up to ${LIMITS.attachmentBytes / 1024 / 1024} MB`),
}

/** Asks for a signed upload link for one file (AC-7). */
export const uploadRequestInput = z.object({ id: uuid, ...uploadFields })
export type UploadRequestInput = z.infer<typeof uploadRequestInput>

/** Confirms an upload landed: the same values as asked for (AC-8). */
export const confirmUploadInput = z.object(uploadFields)
export type ConfirmUploadInput = z.infer<typeof confirmUploadInput>

/** A file as the group sees it. Never the storage key. */
export interface AttachmentView {
  id: string
  bookingId: string
  fileName: string
  contentType: AttachmentDoc['contentType']
  size: number
  createdAt: string
  createdBy: string
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** A booking as the group sees it: every field, its India times for the form, and its files. */
export type BookingView = DistributiveOmit<BookingDoc, '_id'> & {
  id: string
  startTime: string | null
  endTime: string | null
  attachments: AttachmentView[]
}
