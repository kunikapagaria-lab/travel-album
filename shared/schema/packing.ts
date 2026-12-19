import { z } from 'zod'
import { authorship, CAPS, requiredText, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'

/** A section name: trimmed, 1 to 40 characters. An item with no section has `null`. */
export const sectionName = z
  .string()
  .trim()
  .min(1, 'Give the section a name')
  .max(CAPS.section, `Keep the section under ${CAPS.section} characters`)

/** Item text, the same wording on every surface (spec 0013, AC-7). */
export const packingText = z
  .string()
  .trim()
  .min(1, 'Type what to pack')
  .max(CAPS.listText, `Keep it to ${CAPS.listText} characters`)

/**
 * One packing item (spec 0013, spec 0002). `ownerId` null is the shared list;
 * set is that person's private item. The server sets it from the session.
 */
export const packingItemDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    ownerId: userId.nullable(),
    text: requiredText(CAPS.listText),
    section: sectionName.nullable(),
    assigneeId: userId.nullable(),
    packed: z.boolean(),
    packedBy: userId.nullable(),
    sortKey: z.string().min(1).max(64),
    ...authorship,
  })
  .refine((d) => d.ownerId === null || d.assigneeId === null, {
    message: 'A personal item has no assignee',
    path: ['assigneeId'],
  })
  .refine((d) => d.packed === (d.packedBy !== null), {
    message: 'packedBy is set exactly when packed',
    path: ['packedBy'],
  })
export type PackingItemDoc = z.infer<typeof packingItemDoc>

/**
 * Nothing about packing is ever public. Shared items are group level; a
 * personal item (ownerId set) is narrowed to its owner by tripScope (spec 0002).
 */
export const packingItemPrivacy = {
  _id: 'group',
  tripId: 'group',
  ownerId: 'group',
  text: 'group',
  section: 'group',
  assigneeId: 'group',
  packed: 'group',
  packedBy: 'group',
  sortKey: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<PackingItemDoc>
