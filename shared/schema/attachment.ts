import { z } from 'zod'
import { LIMITS } from '../limits.js'
import { CAPS, moment, requiredText, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'

/** File types allowed for attachments (spec 0001). */
export const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const

export const attachmentDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    parent: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('booking'), id: uuid }),
      z.object({ kind: z.literal('trip') }),
    ]),
    r2Key: z.string(),
    fileName: requiredText(CAPS.fileName),
    contentType: z.enum(ATTACHMENT_TYPES),
    size: z.number().int().min(1).max(LIMITS.attachmentBytes),
    createdAt: moment,
    createdBy: userId,
  })
  .refine((a) => a.r2Key === attachmentKey(a.tripId, a._id), {
    message: 'must be trips/{tripId}/{_id}',
    path: ['r2Key'],
  })
export type AttachmentDoc = z.infer<typeof attachmentDoc>

export function attachmentKey(tripId: string, attachmentId: string): string {
  return `${tripPrefix(tripId)}${attachmentId}`
}

/** Every R2 object of a trip lives under this prefix. */
export function tripPrefix(tripId: string): string {
  return `trips/${tripId}/`
}

/** Attachments are never public. */
export const attachmentPrivacy = {
  _id: 'group',
  tripId: 'group',
  parent: 'group',
  r2Key: 'group',
  fileName: 'group',
  contentType: 'group',
  size: 'group',
  createdAt: 'group',
  createdBy: 'group',
} as const satisfies PrivacyMap<AttachmentDoc>
