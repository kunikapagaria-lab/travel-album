import { z } from 'zod'
import { money } from '../money.js'
import { authorship, CAPS, day, moment, place, requiredText, text, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import { checkSpan } from './span.js'
import { travelMinutes } from './travel.js'

export const itemDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    title: requiredText(CAPS.name),
    categoryId: uuid.nullable(),
    /** null means Not scheduled. */
    startDay: day.nullable(),
    /** null means a single day. */
    endDay: day.nullable(),
    startAt: moment.nullable(),
    endAt: moment.nullable(),
    /** Orders untimed items within startDay (fractional index). */
    sortKey: z.string().min(1).max(200),
    place: place.nullable(),
    notes: text(CAPS.notes),
    publicTip: text(CAPS.notes).nullable(),
    estimatedCost: money.nullable(),
    /** Minutes to get there, for the leave by reminder (spec 0012). Missing on old documents reads as null. */
    travelMinutes: travelMinutes.nullable().default(null),
    doneOverride: z.enum(['done', 'not_done']).nullable(),
    ...authorship,
  })
  .superRefine(checkSpan)
export type ItemDoc = z.infer<typeof itemDoc>

export const itemPrivacy = {
  _id: 'group',
  tripId: 'group',
  title: 'public',
  categoryId: 'public',
  startDay: 'public',
  endDay: 'public',
  startAt: 'public',
  endAt: 'public',
  sortKey: 'group',
  place: { name: 'public', '*': 'group' },
  notes: 'group',
  publicTip: 'public',
  estimatedCost: 'public_if_costs',
  travelMinutes: 'group',
  doneOverride: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<ItemDoc>

/** An item's days must sit inside its trip's dates (or it is Not scheduled). */
export { spanInsideTrip as itemInsideTrip } from './span.js'
