import { randomUUID } from 'node:crypto'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import { READ_WINDOW_MS } from '../../shared/reminders.js'
import { MAX_READS_LISTED, type MarkReadInput, type ReadsResponse } from '../../shared/schema/index.js'
import { notificationReads } from '../collections.js'
import { ApiError } from '../errors.js'
import { requireTripMember } from '../membership.js'

/**
 * Read records (spec 0012, AC-8, AC-9, AC-14). A row exists only once a
 * reminder is read; reminders themselves are worked out on the phone. Every
 * query filters by the session user's id, never an id from the request.
 */

/** Rows go this long after they were written (a TTL index on `expiresAt`). */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000

/** Reminders you read in the last 48 hours, newest first. `since` is clamped to that window. */
export async function listReads(userId: string, since?: string, now: Date = new Date()): Promise<ReadsResponse> {
  const floor = new Date(now.getTime() - READ_WINDOW_MS).toISOString()
  const from = since && since > floor ? since : floor
  const rows = await notificationReads
    .find({ ownerId: userId, readAt: { $gte: from } }, { projection: { dedupeKey: 1, readAt: 1 } })
    .sort({ readAt: -1 })
    .limit(MAX_READS_LISTED)
    .toArray()
  return { reads: rows.map((r) => ({ dedupeKey: r.dedupeKey, readAt: r.readAt })) }
}

/**
 * Marks reminders of one trip read. Idempotent: a key already read changes
 * nothing. A trip you are not in, or that does not exist, is a 404 (AC-14).
 */
export async function markRead(userId: string, input: MarkReadInput, now: Date = new Date()): Promise<void> {
  try {
    await requireTripMember(userId, input.tripId)
  } catch (e) {
    if (e instanceof ApiError && e.code === 'forbidden') throw new ApiError('not_found', TRIP_NOT_FOUND)
    throw e
  }
  const at = now.toISOString()
  const expiresAt = new Date(now.getTime() + KEEP_MS)
  await notificationReads.bulkWrite(
    input.reads.map((r) => ({
      updateOne: {
        filter: { ownerId: userId, dedupeKey: r.dedupeKey },
        update: {
          $setOnInsert: {
            _id: randomUUID(),
            tripId: input.tripId,
            type: r.type,
            data: {},
            createdAt: at,
            readAt: at,
            expiresAt,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  )
}
