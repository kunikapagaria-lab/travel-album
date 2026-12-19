import { MongoServerError } from 'mongodb'
import { LIMITS } from '../../shared/limits.js'
import {
  photoKey,
  type AlbumPhotoDoc,
  type AlbumPhotoView,
  type CreatePhotoInput,
  type CreatePhotoResult,
  type PatchPhotoInput,
  type PhotoChanges,
  type PhotoUsage,
} from '../../shared/schema/index.js'
import { albumPhotos, photoUsage } from '../collections.js'
import { ApiError } from '../errors.js'
import { bestEffort, storage } from '../storage/index.js'

/**
 * Album photo sync (spec 0022). Photos belong to the person who uploaded them:
 * every query here filters by that user id and nothing checks trip membership,
 * so a companion or another account only ever gets "not found" (AC-16). Keys
 * and file links never leave this module except as short signed links (AC-17).
 */

/** A page of changes. */
const PAGE = 500
/** A half finished upload is removed after this long (state transitions). */
const PENDING_MAX_MS = 60 * 60 * 1000

const gone = () => new ApiError('not_found', 'Photo not found')
const isDuplicateKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000
const now = () => new Date().toISOString()

export const toPhotoView = (d: AlbumPhotoDoc): AlbumPhotoView => ({
  id: d._id,
  tripId: d.tripId,
  day: d.day,
  itemId: d.itemId,
  bookingId: d.bookingId,
  caption: d.caption,
  favorite: d.favorite,
  sortKey: d.sortKey,
  width: d.width,
  height: d.height,
  takenAt: d.takenAt,
  addedAt: d.addedAt,
  fileName: d.fileName,
  fileSize: d.fileSize,
  fileModified: d.fileModified,
  fullBytes: d.fullBytes,
  thumbBytes: d.thumbBytes,
  isCover: d.isCover === true,
  state: d.state,
  updatedAt: d.updatedAt,
  cursor: d.cursor,
})

const toUsage = (bytes: number): PhotoUsage => ({
  bytes,
  cap: LIMITS.photoCapBytes,
  warnAt: LIMITS.photoWarnBytes,
})

/** The next per account change number. */
async function nextCursor(userId: string): Promise<number> {
  const row = await photoUsage.findOneAndUpdate(
    { _id: userId },
    { $inc: { cursor: 1 }, $setOnInsert: { bytes: 0 } },
    { upsert: true, returnDocument: 'after' },
  )
  return row!.cursor
}

async function usedBytes(userId: string): Promise<number> {
  return (await photoUsage.findOne({ _id: userId }))?.bytes ?? 0
}

/**
 * Reserves space in one atomic update that only matches while the new bytes
 * still fit (AC-14). When the row exists but is too full the filter matches
 * nothing and the upsert collides on _id: that is the "full" answer.
 */
async function reserve(userId: string, add: number): Promise<number> {
  if (add > LIMITS.photoCapBytes) throw quotaFull()
  try {
    const row = await photoUsage.findOneAndUpdate(
      { _id: userId, bytes: { $lte: LIMITS.photoCapBytes - add } },
      { $inc: { bytes: add, cursor: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
    return row!.cursor
  } catch (e) {
    if (isDuplicateKey(e)) throw quotaFull()
    throw e
  }
}

const quotaFull = () => new ApiError('photo_quota', 'Your cloud space is full. Delete photos to add more.')

async function release(userId: string, bytes: number): Promise<void> {
  if (bytes > 0) await photoUsage.updateOne({ _id: userId }, { $inc: { bytes: -bytes } })
}

const keysOf = (d: Pick<AlbumPhotoDoc, 'userId' | 'tripId' | '_id'>) => [
  photoKey(d.userId, d.tripId, d._id, 'full'),
  photoKey(d.userId, d.tripId, d._id, 'thumb'),
]

/** Removes uploads that never confirmed within the hour and returns their space. */
export async function cleanStalePending(userId: string): Promise<void> {
  const cutoff = new Date(Date.now() - PENDING_MAX_MS).toISOString()
  const stale = await albumPhotos
    .find({ userId, state: 'pending', updatedAt: { $lt: cutoff } })
    .limit(50)
    .toArray()
  for (const d of stale) {
    // Claim first so two requests never return the same space twice.
    const claimed = await albumPhotos.findOneAndDelete({
      _id: d._id,
      userId,
      state: 'pending',
      updatedAt: { $lt: cutoff },
    })
    if (!claimed) continue
    await release(userId, claimed.fullBytes + claimed.thumbBytes)
    await bestEffort('stale photo', (s) => s.deleteObjects(keysOf(claimed)))
  }
}

export async function getUsage(userId: string): Promise<PhotoUsage> {
  await cleanStalePending(userId)
  return toUsage(await usedBytes(userId))
}

async function signed(d: AlbumPhotoDoc): Promise<NonNullable<CreatePhotoResult['uploads']>> {
  const s = storage()
  const header = { 'content-type': 'image/jpeg' } as const
  const [full, thumb] = await Promise.all([
    s.createUploadUrl(photoKey(d.userId, d.tripId, d._id, 'full'), 'image/jpeg', d.fullBytes),
    s.createUploadUrl(photoKey(d.userId, d.tripId, d._id, 'thumb'), 'image/jpeg', d.thumbBytes),
  ])
  return { full: { url: full, headers: header }, thumb: { url: thumb, headers: header } }
}

export type CreateOutcome =
  | { kind: 'created'; result: CreatePhotoResult }
  | { kind: 'duplicate'; photo: AlbumPhotoView }

/**
 * Starts an upload (AC-1, AC-9, AC-11, AC-13, AC-14). The record is `pending`
 * and counts against the space until it is confirmed or goes stale. Sending the
 * same id again is safe: it re-signs without reserving twice.
 */
export async function createPhoto(userId: string, input: CreatePhotoInput): Promise<CreateOutcome> {
  await cleanStalePending(userId)

  const same = await albumPhotos.findOne({ _id: input.id })
  if (same) {
    if (same.userId !== userId || same.state === 'deleted')
      throw new ApiError('conflict', 'That photo ID is already taken')
    return {
      kind: 'created',
      result: {
        photo: toPhotoView(same),
        uploads: same.state === 'pending' ? await signed(same) : null,
        usage: toUsage(await usedBytes(userId)),
      },
    }
  }

  const twin = await albumPhotos.findOne({
    userId,
    tripId: input.tripId,
    fileName: input.fileName,
    fileSize: input.fileSize,
    fileModified: input.fileModified,
    live: true,
  })
  if (twin) return { kind: 'duplicate', photo: toPhotoView(twin) }

  const add = input.fullBytes + input.thumbBytes
  const cursor = await reserve(userId, add)
  const doc: AlbumPhotoDoc = {
    _id: input.id,
    userId,
    tripId: input.tripId,
    day: input.day,
    itemId: input.itemId,
    bookingId: input.bookingId,
    caption: input.caption,
    favorite: input.favorite,
    sortKey: input.sortKey,
    width: input.width,
    height: input.height,
    takenAt: input.takenAt,
    addedAt: input.addedAt,
    fileName: input.fileName,
    fileSize: input.fileSize,
    fileModified: input.fileModified,
    fullBytes: input.fullBytes,
    thumbBytes: input.thumbBytes,
    state: 'pending',
    live: true,
    updatedAt: now(),
    cursor,
  }
  try {
    await albumPhotos.insertOne(doc)
  } catch (e) {
    await release(userId, add)
    if (isDuplicateKey(e)) {
      // Another device won the race for the same file: adopt its record (AC-9).
      const winner = await albumPhotos.findOne({
        userId,
        tripId: input.tripId,
        fileName: input.fileName,
        fileSize: input.fileSize,
        fileModified: input.fileModified,
        live: true,
      })
      if (winner) return { kind: 'duplicate', photo: toPhotoView(winner) }
    }
    throw e
  }
  let uploads
  try {
    uploads = await signed(doc)
  } catch (e) {
    // Storage is not set up: give the space back and let the phone keep waiting (AC-18).
    await albumPhotos.deleteOne({ _id: doc._id, userId })
    await release(userId, add)
    throw e
  }
  return { kind: 'created', result: { photo: toPhotoView(doc), uploads, usage: toUsage(await usedBytes(userId)) } }
}

/** Marks an upload ready once both files really exist with the sizes reserved (AC-1; invariant: ready means both files). */
export async function confirmPhoto(userId: string, id: string): Promise<AlbumPhotoView> {
  const doc = await albumPhotos.findOne({ _id: id, userId, state: { $ne: 'deleted' } })
  if (!doc) throw gone()
  if (doc.state === 'ready') return toPhotoView(doc)
  const s = storage()
  const [full, thumb] = await Promise.all(keysOf(doc).map((k) => s.headObject(k)))
  if (!full || !thumb) throw new ApiError('conflict', 'The photo files are not uploaded yet')
  if (full.size !== doc.fullBytes || thumb.size !== doc.thumbBytes) {
    throw new ApiError('conflict', 'The uploaded photo files are not the size that was reserved')
  }
  const cursor = await nextCursor(userId)
  const updated = await albumPhotos.findOneAndUpdate(
    { _id: id, userId, state: 'pending' },
    { $set: { state: 'ready', updatedAt: now(), cursor } },
    { returnDocument: 'after' },
  )
  if (updated) return toPhotoView(updated)
  // Lost a race with another confirm or a delete.
  const again = await albumPhotos.findOne({ _id: id, userId, state: 'ready' })
  if (!again) throw gone()
  return toPhotoView(again)
}

/** Changes since a cursor, with tombstones (AC-8). Pending uploads are not shown. */
export async function listChanges(userId: string, since: number): Promise<PhotoChanges> {
  await cleanStalePending(userId)
  const rows = await albumPhotos
    .find({ userId, cursor: { $gt: since }, state: { $in: ['ready', 'deleted'] } })
    .sort({ cursor: 1 })
    .limit(PAGE + 1)
    .toArray()
  const more = rows.length > PAGE
  const page = more ? rows.slice(0, PAGE) : rows
  return {
    photos: page.map(toPhotoView),
    cursor: page.length ? page[page.length - 1]!.cursor : since,
    more,
    usage: toUsage(await usedBytes(userId)),
  }
}

/**
 * Day, link, caption, favorite, order and cover (AC-5, AC-21). The last write to
 * arrive wins, stamped with server time. Marking a cover first marks this photo,
 * then clears the flag on the album's other photos, each with its own cursor so
 * other devices see every row that changed (AC-22).
 */
export async function patchPhoto(userId: string, id: string, patch: PatchPhotoInput): Promise<AlbumPhotoView> {
  const exists = await albumPhotos.findOne({ _id: id, userId, state: { $ne: 'deleted' } }, { projection: { _id: 1 } })
  if (!exists) throw gone()
  const cursor = await nextCursor(userId)
  const updated = await albumPhotos.findOneAndUpdate(
    { _id: id, userId, state: { $ne: 'deleted' } },
    { $set: { ...patch, updatedAt: now(), cursor } },
    { returnDocument: 'after' },
  )
  if (!updated) throw gone()
  if (patch.isCover === true) await clearOtherCovers(userId, updated.tripId, id, updated.cursor)
  return toPhotoView(updated)
}

/**
 * Clears the cover flag on the other photos of the same account and trip, one
 * cursor each (AC-22). Only photos changed before this one are cleared: when two
 * devices pick at the same moment, each clears the older one, so the newest
 * choice always survives and the album never ends with no cover.
 */
async function clearOtherCovers(userId: string, tripId: string, keepId: string, keepCursor: number): Promise<void> {
  const others = await albumPhotos
    .find(
      { userId, tripId, isCover: true, _id: { $ne: keepId }, cursor: { $lt: keepCursor } },
      { projection: { _id: 1 } },
    )
    .toArray()
  for (const other of others) {
    const cursor = await nextCursor(userId)
    await albumPhotos.updateOne(
      { _id: other._id, userId, isCover: true, cursor: { $lt: keepCursor } },
      { $set: { isCover: false, updatedAt: now(), cursor } },
    )
  }
}

/**
 * Deletes everywhere (AC-6). Claiming the record is one atomic step, so space
 * is freed exactly once however often this repeats (AC-14). Only a tombstone
 * stays: id, owner, trip and times.
 */
export async function deletePhoto(userId: string, id: string): Promise<void> {
  const cursor = await nextCursor(userId)
  const before = await albumPhotos.findOneAndUpdate(
    { _id: id, userId, state: { $ne: 'deleted' } },
    {
      $set: {
        state: 'deleted',
        updatedAt: now(),
        cursor,
        day: null,
        itemId: null,
        bookingId: null,
        caption: '',
        favorite: false,
        isCover: false,
        fileName: '',
        fileSize: 0,
        fileModified: 0,
        fullBytes: 0,
        thumbBytes: 0,
        takenAt: null,
      },
      $unset: { live: '' },
    },
    { returnDocument: 'before' },
  )
  if (!before) return
  await release(userId, before.fullBytes + before.thumbBytes)
  await bestEffort('delete photo', (s) => s.deleteObjects(keysOf(before)))
}

/** A 5 minute link to one file, made only after the owner is checked (AC-17). */
export async function photoUrl(userId: string, id: string, kind: 'full' | 'thumb'): Promise<{ url: string }> {
  const doc = await albumPhotos.findOne({ _id: id, userId, state: 'ready' })
  if (!doc) throw gone()
  const name = doc.fileName.replace(/\.[^.]+$/, '') || 'photo'
  return {
    url: await storage().createDownloadUrl(photoKey(userId, doc.tripId, doc._id, kind), `${name}.jpg`, 'image/jpeg'),
  }
}
