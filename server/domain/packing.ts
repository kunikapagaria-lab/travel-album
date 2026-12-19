import { matchSection } from '../../shared/packing-rules.js'
import {
  packingItemDoc,
  type CreatePackingInput,
  type PackingItemDoc,
  type PackingList,
  type PatchPackingInput,
} from '../../shared/schema/index.js'
import { ApiError } from '../errors.js'

/**
 * Pure packing rules for spec 0013: no database. server/packing/packing.ts
 * reads and writes through tripScope and calls these; the app runs them too so
 * a change shows at once offline.
 */

type Create = {
  id: string
  list: PackingList
  text: string
  section: string | null
  assigneeId: string | null
  packed?: boolean
}
type Patch = {
  text?: string
  section?: string | null
  assigneeId?: string | null
  packed?: boolean
}

export const NOT_A_MEMBER = 'That person is not on this trip'
export const NO_ASSIGNEE_ON_MINE = 'Only the shared list can give an item to someone'

export function checkAssignee(list: PackingList, assigneeId: string | null, memberIds: readonly string[]): void {
  if (assigneeId === null) return
  if (list === 'mine') throw new ApiError('validation_error', NO_ASSIGNEE_ON_MINE, { assigneeId: NO_ASSIGNEE_ON_MINE })
  if (!memberIds.includes(assigneeId))
    throw new ApiError('validation_error', NOT_A_MEMBER, { assigneeId: NOT_A_MEMBER })
}

/** A new item. `existingSections` are the sections already on that list (spelling is reused). */
export function newPackingDoc(
  input: Create,
  tripId: string,
  userId: string,
  memberIds: readonly string[],
  existingSections: readonly (string | null)[],
  sortKey: string,
  now: string,
): PackingItemDoc {
  checkAssignee(input.list, input.assigneeId, memberIds)
  return packingItemDoc.parse({
    _id: input.id,
    tripId,
    ownerId: input.list === 'mine' ? userId : null,
    text: input.text,
    section: matchSection(input.section, existingSections),
    assigneeId: input.assigneeId,
    packed: input.packed ?? false,
    packedBy: input.packed ? userId : null,
    sortKey,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  })
}

/** The item after a change. Ticking sets `packedBy` to the person who ticked; unticking clears it (AC-3). */
export function applyPackingPatch(
  old: PackingItemDoc,
  patch: Patch,
  userId: string,
  memberIds: readonly string[],
  existingSections: readonly (string | null)[],
  now: string,
): PackingItemDoc {
  const list: PackingList = old.ownerId === null ? 'shared' : 'mine'
  if (patch.assigneeId !== undefined) checkAssignee(list, patch.assigneeId, memberIds)
  const next: PackingItemDoc = { ...old, updatedAt: now, updatedBy: userId }
  if (patch.text !== undefined) next.text = patch.text
  if (patch.section !== undefined) next.section = matchSection(patch.section, existingSections)
  if (patch.assigneeId !== undefined) next.assigneeId = patch.assigneeId
  if (patch.packed !== undefined) {
    next.packed = patch.packed
    next.packedBy = patch.packed ? userId : null
  }
  return packingItemDoc.parse(next)
}

export type { CreatePackingInput, PatchPackingInput }
