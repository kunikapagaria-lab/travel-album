import { STUCK_TRIES } from '@/lib/photo-sync-rules'
import { deviceDb, type AlbumPhoto, type DeviceDb, type OutboxRow } from '@/lib/device-store'

/**
 * The outbox of album photo sync (spec 0022): changes made here that the
 * server has not heard yet. This module only reads and writes the phone's own
 * database, so the album code can queue a change inside the same transaction
 * as the change itself, and nothing here talks to the network.
 */

let counter = 0
/** Rises with every call, so rows sort in the order they were made even in one millisecond. */
const nextSeq = () => Date.now() * 1000 + (counter++ % 1000)

export const KICK_EVENT = 'photosync:kick'

/** Asks the sync engine to look at the outbox now. Safe with no engine running. */
export function kickSync(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(KICK_EVENT))
}

const base = (userId: string, photoId: string, tripId: string) => ({
  seq: nextSeq(),
  userId,
  photoId,
  tripId,
  tries: 0,
  nextTry: 0,
  blocked: false,
})

/** The tables a caller must include in its transaction to queue changes. */
export const OUTBOX_TABLES = ['photoOutbox'] as const

export async function queueUpload(db: DeviceDb, photo: Pick<AlbumPhoto, 'id' | 'userId' | 'tripId'>): Promise<void> {
  const id = `upload:${photo.id}`
  if (await db.photoOutbox.get(id)) return
  await db.photoOutbox.add({ id, kind: 'upload', payload: null, ...base(photo.userId, photo.id, photo.tripId) })
}

export type PhotoFields = Partial<
  Pick<AlbumPhoto, 'caption' | 'favorite' | 'itemId' | 'bookingId' | 'day' | 'sortKey'>
> & {
  /** Set or remove the album cover (spec 0022, AC-21). */
  isCover?: boolean
}

/** Queues the fields to send for one photo (AC-5). */
export async function queuePatch(
  db: DeviceDb,
  photo: Pick<AlbumPhoto, 'id' | 'userId' | 'tripId'>,
  fields: PhotoFields,
): Promise<void> {
  if (Object.keys(fields).length === 0) return
  await db.photoOutbox.add({
    id: `patch:${photo.id}:${nextSeq()}`,
    kind: 'patch',
    payload: { ...fields },
    ...base(photo.userId, photo.id, photo.tripId),
  })
}

/** Queues a delete and forgets every other waiting change of that photo (AC-6). */
export async function queueDelete(db: DeviceDb, photo: Pick<AlbumPhoto, 'id' | 'userId' | 'tripId'>): Promise<void> {
  await db.photoOutbox.where('[userId+photoId]').equals([photo.userId, photo.id]).delete()
  await db.photoOutbox.add({
    id: `delete:${photo.id}`,
    kind: 'delete',
    payload: null,
    ...base(photo.userId, photo.id, photo.tripId),
  })
}

/** Everything waiting for one account, oldest first. */
export const outboxRows = (userId: string): Promise<OutboxRow[]> =>
  deviceDb().photoOutbox.where('userId').equals(userId).sortBy('seq')

/** Uploads that failed STUCK_TRIES times or more in a row (not just waiting for a signal). */
export const stuckUploads = (userId: string) =>
  deviceDb()
    .photoOutbox.where('userId')
    .equals(userId)
    .filter((r) => r.kind === 'upload' && r.tries >= STUCK_TRIES)
    .count()

export const waitingUploads = (userId: string) =>
  deviceDb()
    .photoOutbox.where('userId')
    .equals(userId)
    .filter((r) => r.kind === 'upload')
    .count()
