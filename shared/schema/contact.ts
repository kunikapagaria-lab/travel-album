import { z } from 'zod'
import { phone } from '../phone.js'
import { authorship, CAPS, day, requiredText, text, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'

export const contactRole = z.enum(['driver', 'hotel', 'guide', 'emergency', 'other'])

export const contactLink = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('day'), day }),
  z.object({ kind: z.literal('booking'), id: uuid }),
  z.object({ kind: z.literal('item'), id: uuid }),
])
export type ContactLink = z.infer<typeof contactLink>

export const contactDoc = z.object({
  _id: uuid,
  tripId: uuid,
  name: requiredText(CAPS.name),
  role: contactRole,
  phone,
  hasWhatsApp: z.boolean(),
  notes: text(CAPS.notes),
  link: contactLink.nullable(),
  ...authorship,
})
export type ContactDoc = z.infer<typeof contactDoc>

/** Contacts are never public. */
export const contactPrivacy = {
  _id: 'group',
  tripId: 'group',
  name: 'group',
  role: 'group',
  phone: 'group',
  hasWhatsApp: 'group',
  notes: 'group',
  link: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<ContactDoc>
