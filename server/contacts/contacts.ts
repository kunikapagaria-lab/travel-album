import { MongoServerError, type ClientSession } from 'mongodb'
import type { z } from 'zod'
import { LIMITS } from '../../shared/limits.js'
import {
  contactDoc,
  toContactView,
  type ContactDoc,
  type ContactLinkInput,
  type ContactView,
  type createContactInput,
  type patchContactInput,
  type TripDoc,
} from '../../shared/schema/index.js'
import { contacts } from '../collections.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bumpRev } from '../trips/rev.js'

/**
 * Trip contacts (spec 0009). Every function checks membership first and
 * reaches contacts only through tripScope, so an id from another trip is
 * never found (AC-14). Any current member may do all of this. Phone numbers
 * are never logged.
 */

const nowIso = () => new Date().toISOString()
const gone = () => new ApiError('not_found', 'Someone deleted this contact')

type Scope = ReturnType<typeof tripScope>

const byName = (a: ContactDoc, b: ContactDoc) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })

/** Every contact of the trip (at most 200, so no paging). */
export async function listContacts(tripId: string, userId: string): Promise<ContactView[]> {
  const trip = await requireTripMember(userId, tripId)
  const docs = await tripScope(userId, trip).find('contacts').toArray()
  return docs.sort(byName).map(toContactView)
}

/** A link must point inside the trip: a day within its dates, or one of its bookings (spec 0002). */
async function checkLink(scope: Scope, trip: TripDoc, link: ContactLinkInput): Promise<void> {
  if (!link) return
  if (link.kind === 'day') {
    if (link.day < trip.startDay || link.day > trip.endDay) {
      throw new ApiError('validation_error', 'That day is outside the trip dates', { link: 'Pick a day of the trip' })
    }
    return
  }
  const booking = await scope.findOne('bookings', { _id: link.id })
  if (!booking) throw new ApiError('validation_error', 'That booking is gone', { link: 'Pick another booking' })
}

function validated(doc: ContactDoc): ContactDoc {
  const checked = contactDoc.safeParse(doc)
  if (!checked.success) {
    throw new ApiError('validation_error', checked.error.issues[0]?.message ?? 'The contact is not valid')
  }
  return checked.data
}

/**
 * Creates a contact, safe to repeat (spec 0009): the same id again in this
 * trip returns it unchanged, which is also how Undo works after a delete.
 * An id used in another trip is a conflict.
 */
export async function createContact(
  tripId: string,
  userId: string,
  input: z.output<typeof createContactInput>,
): Promise<{ contact: ContactView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const replay = (existing: ContactDoc) => {
    if (existing.tripId !== trip._id) throw new ApiError('conflict', 'That contact ID is already taken')
    return { contact: toContactView(existing), created: false }
  }
  const existing = await contacts.findOne({ _id: input.id })
  if (existing) return replay(existing)

  if ((await scope.countDocuments('contacts')) >= LIMITS.contacts) {
    throw new ApiError('conflict', `This trip already has ${LIMITS.contacts} contacts`)
  }
  await checkLink(scope, trip, input.link)
  const now = nowIso()
  const doc = validated({
    _id: input.id,
    tripId: trip._id,
    name: input.name,
    role: input.role,
    phone: input.phone,
    hasWhatsApp: input.hasWhatsApp,
    notes: input.notes,
    link: input.link,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  })
  try {
    await scope.insertOne('contacts', doc)
    await bumpRev(trip._id)
    return { contact: toContactView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await contacts.findOne({ _id: input.id })
      if (again) return replay(again)
    }
    throw e
  }
}

/** Changes only the fields sent (AC-8). 404 when a companion deleted it meanwhile. */
export async function patchContact(
  tripId: string,
  contactId: string,
  userId: string,
  patch: z.output<typeof patchContactInput>,
): Promise<ContactView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('contacts', { _id: contactId })
  if (!old) throw gone()
  if (patch.link !== undefined) await checkLink(scope, trip, patch.link)

  const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<ContactDoc>
  const doc = validated({ ...old, ...set, updatedAt: nowIso(), updatedBy: userId })
  const res = await scope.updateOne(
    'contacts',
    { _id: contactId },
    { $set: { ...set, updatedAt: doc.updatedAt, updatedBy: userId } },
  )
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toContactView(doc)
}

export async function deleteContact(tripId: string, contactId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const res = await tripScope(userId, trip).deleteOne('contacts', { _id: contactId })
  if (res.deletedCount === 0) throw gone()
  await bumpRev(trip._id)
}

/**
 * Clears the link of every contact pointing at a booking or item that is
 * being deleted (AC-12). Call inside the delete's transaction; the contacts
 * stay, now unlinked. The caller bumps the trip revision in that same
 * transaction (spec 0011, AC-13).
 */
export async function unlinkContacts(
  tripId: string,
  kind: 'booking' | 'item',
  id: string,
  session?: ClientSession,
): Promise<void> {
  await contacts.updateMany(
    { tripId, 'link.kind': kind, 'link.id': id },
    { $set: { link: null, updatedAt: nowIso() } },
    { session },
  )
}
