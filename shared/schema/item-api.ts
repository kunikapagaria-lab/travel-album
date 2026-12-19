import { z } from 'zod'
import { moneyInput } from '../money.js'
import { CAPS, day, uuid } from '../primitives.js'
import type { ItemDoc } from './item.js'
import { travelMinutes } from './travel.js'

/**
 * Request bodies and response shapes for the itinerary API (spec 0006).
 * The item sheet checks the same schemas before it sends.
 */

export const itemTitle = z
  .string()
  .trim()
  .min(1, 'Give it a title')
  .max(CAPS.name, `Keep the title under ${CAPS.name} characters`)

/** India clock time, `HH:mm` (24 hour). */
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time')

/** A maps link a companion typed. Only https, because it opens on everyone's phone (AC-7). */
export const mapsUrl = z
  .string()
  .trim()
  .max(2000, 'That link is too long')
  .pipe(z.url({ protocol: /^https$/, message: 'Paste a link that starts with https://' }))

export const placeInput = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Give the place a name')
    .max(CAPS.name, `Keep the place name under ${CAPS.name} characters`),
  address: z.string().trim().max(CAPS.address, `Keep the address under ${CAPS.address} characters`).optional(),
  mapsUrl: mapsUrl.optional(),
})
export type PlaceInput = z.infer<typeof placeInput>

/** Every field the item sheet edits. `null` clears a field. */
const itemFieldShape = {
  title: itemTitle,
  categoryId: uuid.nullable(),
  /** null means Not scheduled. */
  startDay: day.nullable(),
  /** Last day of an item that spans several days; null means one day. */
  endDay: day.nullable(),
  startTime: clockTime.nullable(),
  /** Optional end time on the item's last day (spec 0010, AC-17). Needs a start time. */
  endTime: clockTime.nullable(),
  place: placeInput.nullable(),
  notes: z.string().max(CAPS.notes, `Keep notes under ${CAPS.notes} characters`),
  publicTip: z.string().max(CAPS.notes, `Keep the tip under ${CAPS.notes} characters`).nullable(),
  estimatedCost: moneyInput.nullable(),
  /** Minutes to get there, for the leave by reminder (spec 0012, AC-12). */
  travelMinutes: travelMinutes.nullable(),
}

/** Field rules that need two fields: a time or last day needs a day; the last day comes after the first. */
function checkDays(
  i: { startDay?: string | null; endDay?: string | null; startTime?: string | null; endTime?: string | null },
  ctx: z.RefinementCtx,
) {
  if (i.endTime && (i.startTime === null || (i.startTime === undefined && i.startDay === null))) {
    ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'Add a start time first' })
  }
  if (i.startDay === null || i.startDay === undefined) {
    if (i.startDay === null && i.endDay)
      ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'Pick a first day before a last day' })
    if (i.startDay === null && i.startTime)
      ctx.addIssue({ code: 'custom', path: ['startTime'], message: 'Pick a day before a time' })
    return
  }
  if (i.endDay && i.endDay <= i.startDay) {
    ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'The last day must be after the first day' })
  }
}

export const createItemInput = z
  .object({
    id: uuid,
    title: itemTitle,
    categoryId: itemFieldShape.categoryId.optional(),
    startDay: itemFieldShape.startDay.optional(),
    endDay: itemFieldShape.endDay.optional(),
    startTime: itemFieldShape.startTime.optional(),
    endTime: itemFieldShape.endTime.optional(),
    place: itemFieldShape.place.optional(),
    notes: itemFieldShape.notes.optional(),
    publicTip: itemFieldShape.publicTip.optional(),
    estimatedCost: itemFieldShape.estimatedCost.optional(),
    travelMinutes: itemFieldShape.travelMinutes.optional(),
    /** Only when Undo puts a deleted item back in its old place (AC-5). */
    sortKey: z.string().min(1).max(200).optional(),
  })
  .superRefine(checkDays)
export type CreateItemInput = z.input<typeof createItemInput>

/** Only the changed fields (AC-4). The server checks the merged item. */
export const patchItemInput = z
  .object(itemFieldShape)
  .partial()
  .superRefine(checkDays)
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchItemInput = z.input<typeof patchItemInput>

/** The neighbours a dragged item lands between, each null at an edge (AC-6). */
export const moveItemInput = z.object({ beforeId: uuid.nullable(), afterId: uuid.nullable() })
export type MoveItemInput = z.infer<typeof moveItemInput>

/** A day's title and note (AC-8). Empty strings clear them. */
export const dayDetailsInput = z.object({
  title: z.string().trim().max(CAPS.name, `Keep the title under ${CAPS.name} characters`).optional(),
  note: z.string().max(CAPS.notes, `Keep the note under ${CAPS.notes} characters`).optional(),
})
export type DayDetailsInput = z.infer<typeof dayDetailsInput>

/** A new item category (AC-9). The icon is a key from the category icon registry; unknown keys show the fallback icon. */
export const createCategoryInput = z.object({
  id: uuid,
  name: z
    .string()
    .trim()
    .min(1, 'Give the category a name')
    .max(CAPS.categoryName, `Keep the name under ${CAPS.categoryName} characters`),
  icon: z.string().regex(/^[a-z_]{1,40}$/, 'Pick an icon'),
})
export type CreateCategoryInput = z.infer<typeof createCategoryInput>

/** An item as the group sees it: every field is group level, plus its India start and end times for the form. */
export type ItemView = Omit<ItemDoc, '_id' | 'tripId'> & {
  id: string
  tripId: string
  startTime: string | null
  endTime: string | null
}

/** Tick or untick an item for the group; null hands it back to the clock (spec 0010, AC-9). */
export const setDoneInput = z.object({ doneOverride: z.enum(['done', 'not_done']).nullable() })
export type SetDoneInput = z.infer<typeof setDoneInput>
