import { z } from 'zod'
import { moment, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import { clockTime } from './item-api.js'

/**
 * Reminder settings and read records (spec 0012). Reminders themselves are
 * worked out on the phone (shared/reminders.ts) and never stored; only each
 * person's settings and the reminders they have read are saved.
 */

export const LEAD_MINUTES = { min: 5, max: 720 } as const
export const FLIGHT_LEAD_MINUTES = { min: 15, max: 1440 } as const
export const MORNING_TIME = { min: '05:00', max: '11:00' } as const
export const MAX_MUTED_TRIPS = 100

/** What a person who never saved settings gets (AC-10). */
export const REMINDER_DEFAULTS = {
  beforeItem: true,
  morningSummary: true,
  leaveBy: true,
  leadMinutes: 30,
  flightLeadMinutes: 180,
  morningTime: '07:00',
  mutedTripIds: [] as string[],
} as const

const whole = (min: number, max: number, what: string) =>
  z
    .number({ message: `${what} must be a whole number` })
    .int(`${what} must be a whole number`)
    .min(min, `${what} must be at least ${min} minutes`)
    .max(max, `${what} can be at most ${max} minutes`)

const morningTime = clockTime.refine(
  (t) => t >= MORNING_TIME.min && t <= MORNING_TIME.max,
  'Pick a time between 05:00 and 11:00',
)

/** The settings a person edits, saved with one full replace (AC-10). */
export const reminderSettingsInput = z.object({
  beforeItem: z.boolean(),
  morningSummary: z.boolean(),
  leaveBy: z.boolean(),
  leadMinutes: whole(LEAD_MINUTES.min, LEAD_MINUTES.max, 'Lead time'),
  flightLeadMinutes: whole(FLIGHT_LEAD_MINUTES.min, FLIGHT_LEAD_MINUTES.max, 'Flight lead time'),
  morningTime,
  mutedTripIds: z
    .array(uuid)
    .max(MAX_MUTED_TRIPS)
    .transform((ids) => [...new Set(ids)]),
})
export type ReminderSettingsInput = z.input<typeof reminderSettingsInput>

/** Settings as the phone and the API hand them around (defaults filled in). */
export interface ReminderSettings {
  beforeItem: boolean
  morningSummary: boolean
  leaveBy: boolean
  leadMinutes: number
  flightLeadMinutes: number
  morningTime: string
  mutedTripIds: string[]
}

export const defaultReminderSettings = (): ReminderSettings => ({ ...REMINDER_DEFAULTS, mutedTripIds: [] })

/** Mute or unmute one trip (AC-11). */
export const mutedInput = z.object({ muted: z.boolean() })
export type MutedInput = z.infer<typeof mutedInput>

export const reminderSettingsDoc = z.object({
  _id: z.string().min(1).max(64),
  beforeItem: z.boolean(),
  morningSummary: z.boolean(),
  leaveBy: z.boolean(),
  leadMinutes: z.number().int().min(LEAD_MINUTES.min).max(LEAD_MINUTES.max),
  flightLeadMinutes: z.number().int().min(FLIGHT_LEAD_MINUTES.min).max(FLIGHT_LEAD_MINUTES.max),
  morningTime,
  mutedTripIds: z.array(uuid).max(MAX_MUTED_TRIPS),
  updatedAt: moment,
})
export type ReminderSettingsDoc = z.infer<typeof reminderSettingsDoc>

export const reminderSettingsPrivacy = {
  _id: 'private',
  beforeItem: 'private',
  morningSummary: 'private',
  leaveBy: 'private',
  leadMinutes: 'private',
  flightLeadMinutes: 'private',
  morningTime: 'private',
  mutedTripIds: 'private',
  updatedAt: 'private',
} as const satisfies PrivacyMap<ReminderSettingsDoc>

/* ---------------------------------------------------------------- read records */

export const REMINDER_TYPES = ['beforeItem', 'leaveBy', 'morning'] as const
export const reminderType = z.enum(REMINDER_TYPES)
export type ReminderType = z.infer<typeof reminderType>

/** Reads one request may carry, and the most the list answers with. */
export const MAX_READS_PER_REQUEST = 100
export const MAX_READS_LISTED = 1000
export const READ_WINDOW_HOURS = 48

const readRef = z
  .object({ type: reminderType, dedupeKey: z.string().min(1).max(200) })
  .refine((r) => r.dedupeKey.startsWith(`${r.type}:`), {
    message: 'The key does not match its type',
    path: ['dedupeKey'],
  })

/** Mark reminders read for one trip (AC-8, AC-9). One trip per request. */
export const markReadInput = z.object({ tripId: uuid, reads: z.array(readRef).min(1).max(MAX_READS_PER_REQUEST) })
export type MarkReadInput = z.infer<typeof markReadInput>

export const readsQuery = z.object({ since: moment.optional() })

/** What the list of read reminders answers with. */
export interface ReadsResponse {
  reads: { dedupeKey: string; readAt: string }[]
}

/** A row exists only once a reminder is read (spec 0012). */
export const notificationDoc = z.object({
  _id: z.string().min(1).max(64),
  ownerId: z.string().min(1).max(64),
  tripId: uuid,
  type: reminderType,
  dedupeKey: z.string().min(1).max(200),
  data: z.record(z.string(), z.unknown()),
  createdAt: moment,
  readAt: moment,
  /** A real date, because MongoDB's TTL index only works on dates: the row goes 90 days after it was written. */
  expiresAt: z.date(),
})
export type NotificationDoc = z.infer<typeof notificationDoc>

export const notificationPrivacy = {
  _id: 'private',
  ownerId: 'private',
  tripId: 'private',
  type: 'private',
  dedupeKey: 'private',
  data: 'private',
  createdAt: 'private',
  readAt: 'private',
  expiresAt: 'private',
} as const satisfies PrivacyMap<NotificationDoc>
