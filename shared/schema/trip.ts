import { z } from 'zod'
import { currency } from '../currency.js'
import { LIMITS } from '../limits.js'
import { money } from '../money.js'
import { authorship, CAPS, day, moment, requiredText, text, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import { coverPhoto } from './photo.js'
import { daysBetween, STAGES } from '../time.js'

export const memberRole = z.enum(['owner', 'editor'])
export type MemberRole = z.infer<typeof memberRole>

export const member = z.object({ userId, role: memberRole, joinedAt: moment })
export type Member = z.infer<typeof member>

export const formerMember = z.object({ userId, name: text(CAPS.name), leftAt: moment })

export const category = z.object({
  id: uuid,
  name: requiredText(CAPS.categoryName),
  icon: z.string().min(1).max(40),
})
export type Category = z.infer<typeof category>

export const dayDetail = z.object({
  title: text(CAPS.name).optional(),
  note: text(CAPS.notes).optional(),
})
export type DayDetail = z.infer<typeof dayDetail>

/** Budget and expense categories: a fixed list, separate from item categories. */
export const spendCategory = z.enum(['stay', 'travel', 'food', 'activities', 'shopping', 'other'])
export type SpendCategory = z.infer<typeof spendCategory>

export const budget = z.object({
  total: money.optional(),
  byCategory: z.partialRecord(spendCategory, money),
})
export type Budget = z.infer<typeof budget>

/**
 * Cover presets (spec 0003). Append only: removing or renaming a key needs a data
 * migration and a new spec. Each key renders through COVER_STYLES in src/lib/covers.ts.
 */
export const COVER_PRESETS = [
  'sunrise',
  'ocean',
  'forest',
  'mountain',
  'desert',
  'city',
  'snow',
  'lagoon',
  'dusk',
  'countryside',
] as const
export type CoverPreset = (typeof COVER_PRESETS)[number]
export const cover = z.enum(COVER_PRESETS)

export const tripDoc = z
  .object({
    _id: uuid,
    name: requiredText(CAPS.name),
    destinations: z.array(requiredText(CAPS.name)).max(LIMITS.destinations),
    startDay: day,
    endDay: day,
    currency,
    cover,
    /** A place photo for the whole group (spec 0008). Optional, so trips made before it still validate. */
    coverPhoto: coverPhoto.nullable().optional(),
    members: z.array(member).min(1).max(LIMITS.members),
    formerMembers: z.array(formerMember),
    inviteToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/)
      .nullable(),
    days: z.record(day, dayDetail),
    categories: z.array(category).max(LIMITS.categories),
    stageOverride: z.enum(STAGES).nullable(),
    budget: budget.optional(),
    /** Goes up by one after every change to the trip or its records, so phones fetch only changed trips (spec 0011). */
    rev: z.number().int().min(1),
    ...authorship,
  })
  .superRefine((t, ctx) => {
    if (t.endDay < t.startDay) {
      ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'must not be before the start day' })
    } else if (daysBetween(t.startDay, t.endDay) + 1 > LIMITS.tripDays) {
      ctx.addIssue({ code: 'custom', path: ['endDay'], message: `a trip can be at most ${LIMITS.tripDays} days` })
    }
    const owners = t.members.filter((m) => m.role === 'owner').length
    if (owners !== 1) ctx.addIssue({ code: 'custom', path: ['members'], message: 'needs exactly one owner' })
    if (new Set(t.members.map((m) => m.userId)).size !== t.members.length) {
      ctx.addIssue({ code: 'custom', path: ['members'], message: 'lists a user twice' })
    }
    for (const key of Object.keys(t.days)) {
      if (key < t.startDay || key > t.endDay) {
        ctx.addIssue({ code: 'custom', path: ['days', key], message: 'is outside the trip dates' })
      }
    }
    if (new Set(t.categories.map((c) => c.id)).size !== t.categories.length) {
      ctx.addIssue({ code: 'custom', path: ['categories'], message: 'repeats a category id' })
    }
  })
export type TripDoc = z.infer<typeof tripDoc>

export const tripPrivacy = {
  _id: 'group',
  name: 'public',
  destinations: 'public',
  startDay: 'public',
  endDay: 'public',
  currency: 'public_if_costs',
  cover: 'public',
  coverPhoto: 'public',
  members: 'group',
  formerMembers: 'group',
  inviteToken: 'group',
  days: { '*': { title: 'public', note: 'group' } },
  categories: 'public',
  stageOverride: 'group',
  budget: 'group',
  rev: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<TripDoc>

/** Categories every new trip starts with (spec 0002). Icon keys resolve through CATEGORY_ICONS in src/lib/icons.ts. */
export const DEFAULT_CATEGORIES: readonly { name: string; icon: string }[] = [
  { name: 'Activity', icon: 'activity' },
  { name: 'Meal', icon: 'meal' },
  { name: 'Stay', icon: 'stay' },
  { name: 'Transfer', icon: 'transfer' },
]
