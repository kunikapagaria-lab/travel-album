import { z } from 'zod'

/** Travel time to an item or booking, whole minutes (spec 0012, AC-12). Group level, never public. */
export const TRAVEL_MINUTES_RANGE = { min: 1, max: 720 } as const

export const travelMinutes = z
  .number({ message: 'Travel time must be a whole number of minutes' })
  .int('Travel time must be a whole number of minutes')
  .min(TRAVEL_MINUTES_RANGE.min, `Travel time must be at least ${TRAVEL_MINUTES_RANGE.min} minute`)
  .max(TRAVEL_MINUTES_RANGE.max, `Travel time can be at most ${TRAVEL_MINUTES_RANGE.max} minutes`)

/** The "Travel time" text field as a value: empty is not set; anything but whole digits fails the schema with its own message. */
export function travelMinutesFromText(raw: string): number | null {
  const t = raw.trim()
  if (!t) return null
  return /^\d+$/.test(t) ? Number(t) : Number.NaN
}
