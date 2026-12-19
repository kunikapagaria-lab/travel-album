import { z } from 'zod'
import { currency } from '../currency.js'
import { LIMITS } from '../limits.js'
import { CAPS, day, userId, uuid } from '../primitives.js'
import { daysBetween, type Stage } from '../time.js'
import { coverPhotoPick, type CoverPhoto } from './photo.js'
import { cover, type Budget, type Category, type CoverPreset, type DayDetail, type MemberRole } from './trip.js'

/**
 * Request bodies and response shapes for the trips API (spec 0005).
 * The client validates forms with the same schemas the server checks.
 */

/** A trip name always starts with a capital: "kerala" is saved and shown as "Kerala". */
export const capitalizeFirst = (text: string) => text.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en'))

export const tripName = z
  .string()
  .trim()
  .min(1, 'Give the trip a name')
  .max(CAPS.name, `Keep the name under ${CAPS.name} characters`)
  .transform(capitalizeFirst)

export const placeName = z
  .string()
  .trim()
  .min(1, 'A place needs a name')
  .max(CAPS.name, `Keep each place under ${CAPS.name} characters`)

export const tripPlaces = z.array(placeName).max(LIMITS.destinations, `Up to ${LIMITS.destinations} places`)

const startDay = z.string().min(1, 'Pick a start day').pipe(day)
const endDay = z.string().min(1, 'Pick an end day').pipe(day)

/** End on or after start, at most 60 days. Returns the message, or null when fine. */
export function tripDatesProblem(start: string, end: string): string | null {
  if (end < start) return 'The end day must be on or after the start day'
  if (daysBetween(start, end) + 1 > LIMITS.tripDays) return `A trip can be at most ${LIMITS.tripDays} days`
  return null
}

const tripFieldsObject = z.object({
  name: tripName,
  destinations: tripPlaces,
  startDay,
  endDay,
  cover,
})

function checkDates(t: { startDay: string; endDay: string }, ctx: z.RefinementCtx) {
  const problem = tripDatesProblem(t.startDay, t.endDay)
  if (problem) ctx.addIssue({ code: 'custom', path: ['endDay'], message: problem })
}

/** The editable fields, all together (the trip form checks these before sending). */
export const tripFields = tripFieldsObject.superRefine(checkDates)
export type TripFields = z.infer<typeof tripFields>

export const createTripInput = tripFieldsObject
  .extend({
    id: uuid,
    /** Spec 0008: the details step sets it; missing means INR. */
    currency: currency.optional(),
    /** Spec 0008: a photo from the destination step; the server fills in the rest. */
    coverPhoto: coverPhotoPick.optional(),
  })
  .superRefine(checkDates)
export type CreateTripInput = z.infer<typeof createTripInput>

export const dateMode = z.enum(['shift', 'trim'])
export type DateMode = z.infer<typeof dateMode>

/** Only the changed fields (AC-5). The server checks the merged dates. */
export const patchTripInput = z
  .object({
    name: tripName.optional(),
    destinations: tripPlaces.optional(),
    cover: cover.optional(),
    startDay: day.optional(),
    endDay: day.optional(),
    dateMode: dateMode.optional(),
    /** Locked once any item has a rough cost (spec 0006, AC-10). */
    currency: currency.optional(),
    /** Spec 0008: pick a place photo, or null to go back to the gradient. */
    coverPhoto: coverPhotoPick.nullable().optional(),
  })
  .refine(
    (p) =>
      ['name', 'destinations', 'cover', 'startDay', 'endDay', 'currency', 'coverPhoto'].some(
        (k) => p[k as keyof typeof p] !== undefined,
      ),
    'Nothing to change',
  )
export type PatchTripInput = z.infer<typeof patchTripInput>

export const handOverInput = z.object({ userId })

/** Start or end a trip by hand, or null to go back to its dates (spec 0010, AC-2, AC-3). Never `planning`. */
export const setStageInput = z.object({
  stageOverride: z
    .enum(['live', 'completed'], { message: 'A trip can be started or ended by hand, not set back to planning' })
    .nullable(),
})
export type SetStageInput = z.infer<typeof setStageInput>

/** One card on home (AC-1). `members` holds the first 4 only. */
export interface TripCard {
  id: string
  name: string
  destinations: string[]
  startDay: string
  endDay: string
  cover: CoverPreset
  coverPhoto: CoverPhoto | null
  stage: Stage
  memberCount: number
  members: { userId: string; name: string; image: string | null }[]
}

/** A current member as the group sees them. Email is group level (spec 0002). */
export interface MemberView {
  userId: string
  name: string
  email: string | null
  image: string | null
  role: MemberRole
}

/** The trip page's data: group level fields, current members, your role, the stage. */
export interface TripView {
  id: string
  name: string
  destinations: string[]
  startDay: string
  endDay: string
  cover: CoverPreset
  coverPhoto: CoverPhoto | null
  currency: string
  categories: Category[]
  /** Day titles and notes by day (spec 0006, AC-8). */
  days: Record<string, DayDetail>
  inviteToken: string | null
  stageOverride: Stage | null
  stage: Stage
  members: MemberView[]
  myRole: MemberRole
  /** The owner's plan (spec 0015). Null when none is set. */
  budget: Budget | null
  updatedAt: string
}

/** What an invite link shows (AC-8). Never names, places or, for non members, the trip id. */
export interface InvitePreview {
  name: string
  startDay: string
  endDay: string
  cover: CoverPreset
  coverPhoto: CoverPhoto | null
  memberCount: number
  full: boolean
  memberTripId: string | null
}

/** POST /trips answer (spec 0008): the view, plus a flag when the chosen photo could not be kept. */
export type CreatedTripView = TripView & { coverPhotoDropped?: true }

/** The 409 the PATCH answers when items would move and no dateMode was sent (AC-6). */
export const DATE_MODE_REQUIRED = 'required'
