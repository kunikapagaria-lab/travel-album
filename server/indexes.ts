import type { Db, IndexDescription } from 'mongodb'

/**
 * Release 1 indexes (spec 0002). Later releases add theirs here.
 * Better Auth's MongoDB adapter creates its own indexes on first use (user_email_uidx,
 * session_token_uidx, session_userId_idx, account_userId_idx, verification_identifier_idx,
 * rateLimit_key_uidx). Only what it leaves out is listed here (spec 0004).
 */
export const INDEXES: Record<string, IndexDescription[]> = {
  trips: [
    { key: { 'members.userId': 1, startDay: -1 }, name: 'members_userId_startDay' },
    {
      key: { inviteToken: 1 },
      name: 'inviteToken_unique',
      unique: true,
      partialFilterExpression: { inviteToken: { $type: 'string' } },
    },
  ],
  items: [{ key: { tripId: 1, startDay: 1 }, name: 'tripId_startDay' }],
  bookings: [{ key: { tripId: 1, startDay: 1 }, name: 'tripId_startDay' }],
  attachments: [{ key: { tripId: 1, 'parent.kind': 1, 'parent.id': 1 }, name: 'tripId_parent' }],
  contacts: [{ key: { tripId: 1 }, name: 'tripId' }],
  // Packing (spec 0013, spec 0002): a list is a trip plus an owner (null for the shared list).
  packingItems: [{ key: { tripId: 1, ownerId: 1 }, name: 'tripId_ownerId' }],
  // To dos (spec 0014): same shape as packing.
  todos: [{ key: { tripId: 1, ownerId: 1 }, name: 'tripId_ownerId' }],
  // Money (spec 0015, spec 0002).
  expenses: [{ key: { tripId: 1, day: 1 }, name: 'tripId_day' }],
  settlements: [{ key: { tripId: 1 }, name: 'tripId' }],
  // Shared itinerary (spec 0024): one record per trip, and one live address per record.
  sharedItineraries: [
    { key: { tripId: 1 }, name: 'tripId_unique', unique: true },
    { key: { slug: 1 }, name: 'slug_unique', unique: true, partialFilterExpression: { slug: { $type: 'string' } } },
  ],

  // Reminders (spec 0012): read records only, one row per reminder you read. They go 90 days after they were written.
  notifications: [
    { key: { ownerId: 1, dedupeKey: 1 }, name: 'ownerId_dedupeKey', unique: true },
    { key: { ownerId: 1, readAt: -1 }, name: 'ownerId_readAt' },
    { key: { tripId: 1 }, name: 'tripId' },
    { key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 },
  ],
  reminderSettings: [{ key: { mutedTripIds: 1 }, name: 'mutedTripIds' }],

  // Album photo sync (spec 0022): changes since a cursor, and one live photo per file per trip.
  albumPhotos: [
    { key: { userId: 1, cursor: 1 }, name: 'userId_cursor' },
    {
      key: { userId: 1, tripId: 1, fileName: 1, fileSize: 1, fileModified: 1 },
      name: 'userId_tripId_file_unique',
      unique: true,
      partialFilterExpression: { live: true },
    },
    { key: { userId: 1, state: 1, updatedAt: 1 }, name: 'userId_state_updatedAt' },
    // Finds an album's cover without a scan when a new one is set (AC-22).
    { key: { userId: 1, tripId: 1 }, name: 'userId_tripId_cover', partialFilterExpression: { isCover: true } },
  ],

  // Place photo search cache (spec 0008): entries go after 30 days.
  placePhotos: [{ key: { fetchedAt: 1 }, name: 'fetchedAt_ttl', expireAfterSeconds: 30 * 24 * 60 * 60 }],

  // Itinerary reading counters (spec 0026): a day's count goes a day after it ends.
  aiUsage: [{ key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 }],

  // Better Auth (spec 0004): expired sessions are removed by MongoDB itself.
  session: [{ key: { expiresAt: 1 }, name: 'expiresAt_ttl', expireAfterSeconds: 0 }],
}

/** Creates every index. Idempotent: an index that already exists with the same spec is left alone. */
export async function ensureIndexes(db: Db): Promise<string[]> {
  const created: string[] = []
  for (const [name, specs] of Object.entries(INDEXES)) {
    const names = await db.collection(name).createIndexes(specs)
    created.push(...names.map((n) => `${name}.${n}`))
  }
  return created
}
