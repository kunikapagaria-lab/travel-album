import type { ClientSession } from 'mongodb'
import { trips } from '../collections.js'

/**
 * The trip revision (spec 0011, AC-13). Phones send the revisions they hold to
 * POST /api/sync and get back only trips whose number moved.
 *
 * Writes to the trip document itself put `REV_BUMP` into that same update.
 * Writes to items, bookings, attachments and contacts call `bumpRev` once the
 * write has succeeded (inside its transaction when it has one), never before:
 * a phone that sees the new number must also see the change.
 */
export const REV_BUMP = { $inc: { rev: 1 } } as const

export async function bumpRev(tripId: string, session?: ClientSession): Promise<void> {
  await trips.updateOne({ _id: tripId }, REV_BUMP, { session })
}

/** Trips saved before revisions existed have none yet; they count as 0 until the backfill runs. */
export const revOf = (trip: { rev?: number }) => trip.rev ?? 0
