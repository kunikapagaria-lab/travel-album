import { z } from 'zod'
import { normalizePhone } from '../phone.js'
import { CAPS, day, uuid } from '../primitives.js'
import { contactRole, type ContactDoc } from './contact.js'

/**
 * Request bodies and response shapes for the contacts API (spec 0009).
 * The contact sheet checks the same schemas before it sends.
 */

export const PHONE_MESSAGE = 'Enter a 10 digit Indian number, or start with + and the country code'
export const PHONE_HINT = 'Indian numbers as is. Other countries: start with + and the code.'

export const contactName = z
  .string()
  .trim()
  .min(1, 'Give the contact a name')
  .max(CAPS.name, `Keep the name under ${CAPS.name} characters`)

/** What people type, stored as E.164 (AC-6). */
export const phoneInput = z
  .string()
  .transform((s, ctx) => {
    const e164 = normalizePhone(s)
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: PHONE_MESSAGE })
      return z.NEVER
    }
    return e164
  })

const notesInput = z.string().max(CAPS.notes, `Keep notes under ${CAPS.notes} characters`)

/** The form links a contact to a day or a booking only (spec 0009); item links stay valid in the model. */
export const contactLinkInput = z
  .discriminatedUnion('kind', [z.object({ kind: z.literal('day'), day }), z.object({ kind: z.literal('booking'), id: uuid })])
  .nullable()
export type ContactLinkInput = z.infer<typeof contactLinkInput>

export const createContactInput = z.object({
  id: uuid,
  name: contactName,
  role: contactRole,
  phone: phoneInput,
  hasWhatsApp: z.boolean(),
  notes: notesInput.default(''),
  link: contactLinkInput.default(null),
})
export type CreateContactInput = z.input<typeof createContactInput>

export const patchContactInput = z
  .object({
    name: contactName.optional(),
    role: contactRole.optional(),
    phone: phoneInput.optional(),
    hasWhatsApp: z.boolean().optional(),
    notes: notesInput.optional(),
    link: contactLinkInput.optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchContactInput = z.input<typeof patchContactInput>

/** A contact as the group sees it: the record with `_id` as `id`, without `tripId`. */
export type ContactView = Omit<ContactDoc, '_id' | 'tripId'> & { id: string }

export function toContactView(doc: ContactDoc): ContactView {
  const { _id, tripId: _trip, ...rest } = doc
  return { id: _id, ...rest }
}
