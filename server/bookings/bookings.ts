import { MongoServerError } from 'mongodb'
import type { z } from 'zod'
import { BOOKING_NOT_FOUND } from '../../shared/errors.js'
import { LIMITS } from '../../shared/limits.js'
import type {
  AttachmentDoc,
  BookingDoc,
  BookingView,
  createBookingInput,
  patchBookingInput,
} from '../../shared/schema/index.js'
import { bookings } from '../collections.js'
import { mongoClient } from '../db.js'
import { applyBookingPatch, changedBookingFields, newBookingDoc, toBookingView } from '../domain/bookings.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { unlinkContacts } from '../contacts/contacts.js'
import { bumpRev } from '../trips/rev.js'

/**
 * Bookings and tickets (spec 0007). Every function checks membership first
 * and touches bookings and their files only through tripScope, so an id from
 * another trip is never found (AC-13). Any current member may do all of this.
 */

const nowIso = () => new Date().toISOString()
const gone = () => new ApiError('not_found', BOOKING_NOT_FOUND)

type Scope = ReturnType<typeof tripScope>

const ofBooking = (bookingId: string) => ({ 'parent.kind': 'booking' as const, 'parent.id': bookingId })

async function filesOf(scope: Scope, bookingId: string): Promise<AttachmentDoc[]> {
  return scope.find('attachments', ofBooking(bookingId)).sort({ createdAt: 1, _id: 1 }).toArray()
}

/** Every booking in the trip with its files, in one response. Bounded by 200 bookings and 100 files. */
export async function listBookings(tripId: string, userId: string): Promise<BookingView[]> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const [docs, files] = await Promise.all([
    scope.find('bookings').toArray(),
    scope.find('attachments', { 'parent.kind': 'booking' }).sort({ createdAt: 1, _id: 1 }).toArray(),
  ])
  const byBooking = new Map<string, AttachmentDoc[]>()
  for (const f of files) {
    if (f.parent.kind !== 'booking') continue
    const list = byBooking.get(f.parent.id) ?? []
    list.push(f)
    byBooking.set(f.parent.id, list)
  }
  return docs.map((d) => toBookingView(d, byBooking.get(d._id)))
}

/**
 * Creates a booking, safe to repeat (AC-14): the same id again in this trip
 * returns the existing booking unchanged; an id used in another trip is a conflict.
 */
export async function createBooking(
  tripId: string,
  userId: string,
  input: z.output<typeof createBookingInput>,
): Promise<{ booking: BookingView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const replay = async (existing: BookingDoc) => {
    if (existing.tripId !== trip._id) throw new ApiError('conflict', 'That booking ID is already taken')
    return { booking: toBookingView(existing, await filesOf(scope, existing._id)), created: false }
  }
  const existing = await bookings.findOne({ _id: input.id })
  if (existing) return replay(existing)

  if ((await scope.countDocuments('bookings')) >= LIMITS.bookings) {
    throw new ApiError('conflict', `A trip can hold up to ${LIMITS.bookings} bookings. Delete some to add more`)
  }
  const doc = newBookingDoc(input, trip, userId, nowIso())
  try {
    await scope.insertOne('bookings', doc)
    await bumpRev(trip._id)
    return { booking: toBookingView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await bookings.findOne({ _id: input.id })
      if (again) return replay(again)
    }
    throw e
  }
}

/** Changes only the fields sent (AC-6). 404 when a companion deleted it meanwhile (AC-14). */
export async function patchBooking(
  tripId: string,
  bookingId: string,
  userId: string,
  patch: z.output<typeof patchBookingInput>,
): Promise<BookingView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('bookings', { _id: bookingId })
  if (!old) throw gone()

  const doc = applyBookingPatch(old, patch, trip, userId, nowIso())
  const res = await scope.updateOne('bookings', { _id: bookingId }, { $set: changedBookingFields(old, doc) })
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toBookingView(doc, await filesOf(scope, bookingId))
}

/**
 * Deletes a booking and its file records together (AC-10). Returns the
 * storage keys of its files, for the caller to remove best effort.
 */
export async function deleteBooking(tripId: string, bookingId: string, userId: string): Promise<{ r2Keys: string[] }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const files = await filesOf(scope, bookingId)
  const session = mongoClient.startSession()
  try {
    await session.withTransaction(async () => {
      const res = await scope.deleteOne('bookings', { _id: bookingId }, { session })
      if (res.deletedCount === 0) throw gone()
      await scope.deleteMany('attachments', ofBooking(bookingId), { session })
      // Contacts linked to it stay, now unlinked (spec 0009, AC-12).
      await unlinkContacts(trip._id, 'booking', bookingId, session)
      await bumpRev(trip._id, session)
    })
  } finally {
    await session.endSession()
  }
  return { r2Keys: files.map((f) => f.r2Key) }
}
