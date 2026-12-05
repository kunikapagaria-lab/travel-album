import { z } from 'zod'
import { uuid, userId } from '../primitives.js'
import { packingText, sectionName, type PackingItemDoc } from './packing.js'

/**
 * Request bodies and response shapes for the packing API (spec 0013). The
 * app checks the same schemas before it sends.
 */

export const PACKING_LISTS = ['shared', 'mine'] as const
export const packingList = z.enum(PACKING_LISTS)
export type PackingList = z.infer<typeof packingList>

/** One paste adds at most this many items (AC-8). */
export const MAX_PASTE_ITEMS = 100

export const createPackingInput = z.object({
  id: uuid,
  list: packingList,
  text: packingText,
  section: sectionName.nullable().default(null),
  /** Shared list only; refused on Mine. */
  assigneeId: userId.nullable().default(null),
  /** Only Undo sends this, to bring a ticked item back ticked (AC-11). */
  packed: z.boolean().default(false),
})
export type CreatePackingInput = z.input<typeof createPackingInput>

export const bulkPackingInput = z.object({
  list: packingList,
  section: sectionName.nullable().default(null),
  items: z
    .array(z.object({ id: uuid, text: packingText }))
    .min(1, 'Nothing to add')
    .max(MAX_PASTE_ITEMS, `Paste at most ${MAX_PASTE_ITEMS} items at a time`),
})
export type BulkPackingInput = z.input<typeof bulkPackingInput>

export const patchPackingInput = z
  .object({
    text: packingText.optional(),
    section: sectionName.nullable().optional(),
    assigneeId: userId.nullable().optional(),
    packed: z.boolean().optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchPackingInput = z.input<typeof patchPackingInput>

export const untickPackingInput = z.object({ list: packingList })
export type UntickPackingInput = z.input<typeof untickPackingInput>

/** An item as its reader sees it: `_id` as `id`, `list` instead of `ownerId`, no `tripId`. */
export type PackingItemView = Omit<PackingItemDoc, '_id' | 'tripId' | 'ownerId'> & {
  id: string
  list: PackingList
  /** The saved name of the person who ticked it when they have since left the trip (AC-3). Trip views never carry former members, so it comes with the item. */
  packedByName?: string
}

export function toPackingView(doc: PackingItemDoc, formerNames?: ReadonlyMap<string, string>): PackingItemView {
  const { _id, tripId: _trip, ownerId, ...rest } = doc
  const former = doc.packedBy ? formerNames?.get(doc.packedBy) : undefined
  return { id: _id, list: ownerId === null ? 'shared' : 'mine', ...rest, ...(former ? { packedByName: former } : {}) }
}
