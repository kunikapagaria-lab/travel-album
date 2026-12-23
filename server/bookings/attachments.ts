import { MongoServerError } from 'mongodb'
import { BOOKING_NOT_FOUND, FILE_ID_TAKEN } from '../../shared/errors.js'
import { LIMITS } from '../../shared/limits.js'
import {
  attachmentDoc,
  attachmentKey,
  type AttachmentDoc,
  type AttachmentView,
  type ConfirmUploadInput,
  type TripDoc,
  type UploadRequestInput,
} from '../../shared/schema/index.js'
import { attachments } from '../collections.js'
import { toAttachmentView } from '../domain/bookings.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bestEffort, storage } from '../storage/index.js'
import { bumpRev } from '../trips/rev.js'

/**
 * Ticket files (spec 0007, AC-7 to AC-10). Membership is checked before any
 * link is signed (AC-13), and every record is reached through tripScope, so a
 * booking or file id from another trip is simply not found.
 */

const bookingGone = () => new ApiError('not_found', BOOKING_NOT_FOUND)
const fileGone = () => new ApiError('not_found', 'This file was deleted')
const tooMany = () =>
  new ApiError('conflict', `A trip can hold up to ${LIMITS.attachments} files. Delete some to add more`)

async function memberScope(tripId: string, userId: string) {
  const trip = await requireTripMember(userId, tripId)
  return { trip, scope: tripScope(userId, trip) }
}

async function requireBooking(scope: ReturnType<typeof tripScope>, bookingId: string) {
  if (!(await scope.findOne('bookings', { _id: bookingId }))) throw bookingGone()
}

/** The same file again: fine when it is this booking's, a conflict anywhere else. */
function replayOf(existing: AttachmentDoc, trip: TripDoc, bookingId: string): AttachmentView {
  if (existing.tripId !== trip._id || existing.parent.kind !== 'booking' || existing.parent.id !== bookingId) {
    throw new ApiError('conflict', FILE_ID_TAKEN)
  }
  return toAttachmentView(existing)
}

/**
 * A signed PUT for one file (AC-7, AC-8). No record yet: it is written only on
 * confirm. The 100 file limit is checked here and again on confirm.
 */
export async function requestUpload(
  tripId: string,
  bookingId: string,
  userId: string,
  input: UploadRequestInput,
): Promise<{ url: string; headers: { 'content-type': string } }> {
  const { trip, scope } = await memberScope(tripId, userId)
  await requireBooking(scope, bookingId)
  if (await attachments.findOne({ _id: input.id }, { projection: { _id: 1 } })) {
    throw new ApiError('conflict', FILE_ID_TAKEN)
  }
  if ((await scope.countDocuments('attachments')) >= LIMITS.attachments) throw tooMany()
  const url = await storage().createUploadUrl(attachmentKey(trip._id, input.id), input.contentType, input.size)
  return { url, headers: { 'content-type': input.contentType } }
}

/**
 * Records an upload once the object is really there with the size and type
 * asked for (AC-8). Safe to repeat: a second confirm returns the same record.
 */
export async function confirmUpload(
  tripId: string,
  bookingId: string,
  attachmentId: string,
  userId: string,
  input: ConfirmUploadInput,
): Promise<{ attachment: AttachmentView; created: boolean }> {
  const { trip, scope } = await memberScope(tripId, userId)
  await requireBooking(scope, bookingId)
  const existing = await attachments.findOne({ _id: attachmentId })
  if (existing) return { attachment: replayOf(existing, trip, bookingId), created: false }
  if ((await scope.countDocuments('attachments')) >= LIMITS.attachments) throw tooMany()

  const key = attachmentKey(trip._id, attachmentId)
  const stored = await storage().headObject(key)
  if (!stored) throw new ApiError('validation_error', "The file didn't arrive. Try uploading it again")
  if (stored.size !== input.size || stored.size > LIMITS.attachmentBytes) {
    throw new ApiError('validation_error', "The uploaded file isn't the size expected. Try uploading it again")
  }
  if (stored.contentType !== input.contentType) {
    throw new ApiError('validation_error', "The uploaded file isn't the type expected. Try uploading it again")
  }

  const doc = attachmentDoc.parse({
    _id: attachmentId,
    tripId: trip._id,
    parent: { kind: 'booking', id: bookingId },
    r2Key: key,
    fileName: input.fileName,
    contentType: input.contentType,
    size: stored.size,
    createdAt: new Date().toISOString(),
    createdBy: userId,
  }) as AttachmentDoc
  try {
    await scope.insertOne('attachments', doc)
  } catch (e) {
    // Two confirms of the same file raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await attachments.findOne({ _id: attachmentId })
      if (again) return { attachment: replayOf(again, trip, bookingId), created: false }
    }
    throw e
  }
  await bumpRev(trip._id)
  return { attachment: toAttachmentView(doc), created: true }
}

/** A signed GET valid for 5 minutes, opening inline under the file's name (AC-9). */
export async function downloadUrl(tripId: string, attachmentId: string, userId: string): Promise<string> {
  const { scope } = await memberScope(tripId, userId)
  const file = await scope.findOne('attachments', { _id: attachmentId })
  if (!file) throw fileGone()
  return storage().createDownloadUrl(file.r2Key, file.fileName, file.contentType)
}

/** Deletes the record, then its stored object best effort (AC-9). */
export async function deleteAttachment(tripId: string, attachmentId: string, userId: string): Promise<void> {
  const { trip, scope } = await memberScope(tripId, userId)
  const file = await scope.findOne('attachments', { _id: attachmentId })
  if (!file) throw fileGone()
  const res = await scope.deleteOne('attachments', { _id: attachmentId })
  if (res.deletedCount === 0) throw fileGone()
  await bumpRev(trip._id)
  await bestEffort(`attachment ${attachmentId}`, (s) => s.deleteObjects([file.r2Key]))
}
