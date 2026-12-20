import { liveQuery } from 'dexie'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import {
  type BatchResult,
  type LinkOption,
  type StorageFacts,
  cleanCaption,
  comparePhotos,
  choosePhotoDay,
  endSortKey,
  FULL_SIDE,
  isDuplicate,
  isTooLarge,
  keyBetween,
  linkAfterMove,
  newSortKey,
  parseExifDate,
  renumbered,
  THUMB_SIDE,
} from '@/lib/album-rules'
import {
  askPersist,
  DEVICE_SAVE_FAILED,
  DeviceStorageError,
  encodeJpeg,
  removeDeviceCover,
  saveDeviceCover,
} from '@/lib/device-db'
import { type Album, type AlbumPhoto, deviceDb, isQuotaError } from '@/lib/device-store'
import { kickSync, queueDelete, queuePatch, queueUpload, type PhotoFields } from '@/lib/photo-outbox'
import { spaceLeft } from '@/lib/photo-sync-rules'

/**
 * The trip album on this device (spec 0016). Everything here reads and writes
 * the browser's own database through Dexie and nothing else: this module
 * imports no API client. A change is saved here first and queued in the outbox
 * in the same step, and the sync engine (`photo-sync.ts`) sends it later, so
 * adding and editing never wait for the network (spec 0022, AC-2). Every row
 * carries the account it belongs to (spec 0016, AC-23).
 */

export type { Album, AlbumPhoto } from '@/lib/device-store'
export { DeviceStorageError }

const FULL_QUALITY = 0.85
const THUMB_QUALITY = 0.8
/** How many photos are shrunk at once (AC-10). */
const WORKERS = 2

export interface AddContext {
  /** The day you added from (a day's "+", Today, or an item's first day), else null. */
  day: string | null
  itemId?: string | null
  bookingId?: string | null
}

export interface TripFacts {
  id: string
  name: string
  startDay: string
  endDay: string
}

/** Reads the date a photo was taken from its own data, as written. Null when there is none. */
async function readTakenAt(file: File): Promise<string | null> {
  try {
    const { parse } = await import('exifr/dist/lite.esm.mjs')
    const tags = await parse(file, { exif: ['DateTimeOriginal', 'CreateDate'], ifd0: false, reviveValues: false })
    return parseExifDate(tags?.DateTimeOriginal) ?? parseExifDate(tags?.CreateDate)
  } catch {
    return null
  }
}

interface Shrunk {
  full: Blob
  thumb: Blob
  width: number
  height: number
}

async function shrink(file: File): Promise<Shrunk> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new UnreadableError("This browser can't open that file as a photo")
  }
  try {
    const full = await encodeJpeg(bitmap, FULL_SIDE, FULL_QUALITY)
    const thumb = await encodeJpeg(bitmap, THUMB_SIDE, THUMB_QUALITY)
    return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height }
  } catch {
    throw new UnreadableError("That photo couldn't be processed")
  } finally {
    bitmap.close()
  }
}

class UnreadableError extends Error {}

/** Makes the album row on the first photo, and keeps the trip's name and days fresh (AC-25). */
export async function ensureAlbum(userId: string, trip: TripFacts): Promise<void> {
  const db = deviceDb()
  const key = [userId, trip.id] as never
  const existing = await db.albums.get(key)
  await db.albums.put({
    // Keep every saved field (the cover sync stamp and pending flag of spec 0022 too); only the trip facts change.
    ...existing,
    userId,
    tripId: trip.id,
    coverPhotoId: existing?.coverPhotoId ?? null,
    tripName: trip.name,
    startDay: trip.startDay,
    endDay: trip.endDay,
    updatedAt: new Date().toISOString(),
    // The export time must survive every refresh of the name and days (spec 0017, AC-15).
    lastExportedAt: existing?.lastExportedAt ?? null,
  })
}

/** Refreshes the saved name and days of an album that already exists. Quiet when storage is unavailable. */
export async function refreshAlbum(userId: string, trip: TripFacts): Promise<void> {
  try {
    const existing = await deviceDb().albums.get([userId, trip.id] as never)
    if (
      existing &&
      (existing.tripName !== trip.name || existing.startDay !== trip.startDay || existing.endDay !== trip.endDay)
    ) {
      await ensureAlbum(userId, trip)
    }
  } catch {
    // Nothing to refresh when the database is unavailable.
  }
}

export interface AddOptions {
  files: readonly File[]
  userId: string
  trip: TripFacts
  context: AddContext
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

/**
 * Adds a batch (AC-10 to AC-12, AC-14). Two photos at a time. Each is saved
 * whole in one step, so stopping, a full disk or closing the app never leaves
 * half a photo behind.
 */
export async function addPhotos(opts: AddOptions): Promise<BatchResult> {
  const { files, userId, trip, context, onProgress, signal } = opts
  const db = deviceDb()
  const result: BatchResult = {
    added: 0,
    duplicates: 0,
    unreadable: [],
    notAdded: 0,
    stoppedFull: false,
    stoppedByUser: false,
  }
  const known = await db.photos.where('[userId+tripId]').equals([userId, trip.id]).toArray()
  const seen = known.map((p) => ({ fileName: p.fileName, fileSize: p.fileSize, fileModified: p.fileModified }))
  const startedAt = Date.now()
  let next = 0
  let done = 0
  let stop = false
  // Room in the cloud space for photos still to be added (AC-13). Unknown usage never blocks.
  let left = spaceLeft((await db.photoSync.get(userId))?.usage ?? null, await waitingBytes(userId))

  const one = async (file: File, index: number) => {
    const facts = { fileName: file.name, fileSize: file.size, fileModified: file.lastModified }
    if (isTooLarge(file.size)) {
      result.unreadable.push({ name: file.name, reason: 'Too large (over 50 MB)' })
      return
    }
    if (isDuplicate(seen, facts)) {
      result.duplicates++
      return
    }
    seen.push(facts) // So the same file twice in one pick is also caught.
    let shrunk: Shrunk
    let takenAt: string | null
    try {
      takenAt = await readTakenAt(file)
      shrunk = await shrink(file)
    } catch (e) {
      result.unreadable.push({ name: file.name, reason: e instanceof UnreadableError ? e.message : "Couldn't be read" })
      return
    }
    const need = shrunk.full.size + shrunk.thumb.size
    if (left !== null && need > left) {
      result.stoppedQuota = true
      stop = true
      return
    }
    if (left !== null) left -= need
    const id = uuidv7()
    const row: AlbumPhoto = {
      id,
      userId,
      tripId: trip.id,
      day: choosePhotoDay({ contextDay: context.day, takenAt, fileModified: file.lastModified }),
      itemId: context.itemId ?? null,
      bookingId: context.bookingId ?? null,
      thumb: shrunk.thumb,
      width: shrunk.width,
      height: shrunk.height,
      takenAt,
      addedAt: new Date(startedAt).toISOString(),
      caption: '',
      favorite: false,
      sortKey: newSortKey(takenAt, startedAt, index),
      ...facts,
      sync: 'local',
      syncError: null,
    }
    try {
      await db.transaction('rw', ['photos', 'photoFiles', 'photoOutbox'], async () => {
        await db.photos.add(row)
        await db.photoFiles.add({ photoId: id, blob: shrunk.full, size: shrunk.full.size })
        await queueUpload(db, row)
      })
      result.added++
      askPersist()
    } catch (e) {
      if (left !== null) left += need
      if (isQuotaError(e)) {
        result.stoppedFull = true
        stop = true
      } else {
        result.unreadable.push({ name: file.name, reason: "Couldn't be saved on this device" })
      }
    }
  }

  const worker = async () => {
    while (!stop) {
      if (signal?.aborted) {
        result.stoppedByUser = true
        return
      }
      const index = next++
      if (index >= files.length) return
      await one(files[index]!, index)
      done++
      onProgress?.(done, files.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(WORKERS, files.length) }, worker))
  result.notAdded = result.stoppedQuota
    ? files.length - result.added - result.duplicates - result.unreadable.length
    : files.length - done
  if (result.added > 0) await ensureAlbum(userId, trip).catch(() => undefined)
  kickSync()
  return result
}

const fail = <T>(run: () => Promise<T>): Promise<T> =>
  run().catch((e) => {
    throw e instanceof DeviceStorageError ? e : new DeviceStorageError(DEVICE_SAVE_FAILED)
  })

export const updatePhoto = (id: string, patch: PhotoFields) =>
  fail(async () => {
    const next = { ...patch }
    if (typeof next.caption === 'string') next.caption = cleanCaption(next.caption)
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoOutbox'], async () => {
      const photo = await db.photos.get(id)
      if (!photo) return
      await db.photos.update(id, next)
      await queuePatch(db, photo, next)
    })
    kickSync()
  })

export const setFavorites = (ids: readonly string[], favorite: boolean) =>
  fail(async () => {
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoOutbox'], async () => {
      for (const photo of await db.photos.bulkGet([...ids])) {
        if (!photo) continue
        await db.photos.update(photo.id, { favorite })
        await queuePatch(db, photo, { favorite })
      }
    })
    kickSync()
  })

/** Moves photos to a day (null = "Not on a trip day") at the end of it, detaching links the day does not cover (AC-16). */
export async function movePhotos(
  userId: string,
  tripId: string,
  ids: readonly string[],
  day: string | null,
  options: readonly LinkOption[],
): Promise<void> {
  await fail(async () => {
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoOutbox'], async () => {
      const all = await db.photos.where('[userId+tripId]').equals([userId, tripId]).toArray()
      const moving = new Set(ids)
      let last = all.filter((p) => !moving.has(p.id) && p.day === day).map((p) => p.sortKey)
      for (const p of all.filter((x) => moving.has(x.id)).sort(comparePhotos)) {
        const key = endSortKey(last, p.sortKey)
        last = [...last, key]
        const link = linkAfterMove({ itemId: p.itemId, bookingId: p.bookingId }, options, day)
        await db.photos.update(p.id, { day, sortKey: key, ...link })
        await queuePatch(db, p, { day, sortKey: key, ...link })
      }
    })
    kickSync()
  })
}

/** Attaches a photo to one item or booking, or detaches it with null (AC-16). */
export const attachPhoto = (id: string, link: { itemId: string | null; bookingId: string | null }) =>
  updatePhoto(id, link)

/** Drops a photo between two neighbours of its day: only the dragged photo changes unless the gap ran out (AC-17). */
export async function reorderPhoto(
  userId: string,
  tripId: string,
  id: string,
  dayPhotos: readonly AlbumPhoto[],
  toIndex: number,
): Promise<void> {
  await fail(async () => {
    const others = dayPhotos.filter((p) => p.id !== id)
    const before = others[toIndex - 1]?.sortKey ?? null
    const after = others[toIndex]?.sortKey ?? null
    const { key, renumber } = keyBetween(before, after)
    const db = deviceDb()
    // Only photos whose order key changed are sent (AC-5).
    const moved = dayPhotos.find((p) => p.id === id)!
    if (!renumber) {
      await db.transaction('rw', ['photos', 'photoOutbox'], async () => {
        await db.photos.update(id, { sortKey: key })
        await queuePatch(db, moved, { sortKey: key })
      })
      return kickSync()
    }
    const order = [...others]
    order.splice(toIndex, 0, moved)
    const keys = renumbered(order.map((p, i) => ({ ...p, sortKey: i })))
    await db.transaction('rw', ['photos', 'photoOutbox'], async () => {
      for (const [pid, k] of keys) {
        const photo = dayPhotos.find((p) => p.id === pid)
        if (photo && photo.sortKey === k) continue
        await db.photos.update(pid, { sortKey: k })
        if (photo) await queuePatch(db, photo, { sortKey: k })
      }
    })
    kickSync()
    void userId
    void tripId
  })
}

/** Deletes photos with their full images, and clears the cover when it was one of them (AC-18). The delete is queued, so it reaches every device (spec 0022, AC-6). */
export async function deletePhotos(userId: string, tripId: string, ids: readonly string[]): Promise<void> {
  await fail(async () => {
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoFiles', 'albums', 'deviceCovers', 'photoOutbox'], async () => {
      const album = await db.albums.get([userId, tripId] as never)
      for (const id of ids) await queueDelete(db, { id, userId, tripId })
      await db.photos.bulkDelete([...ids])
      await db.photoFiles.bulkDelete([...ids])
      if (album?.coverPhotoId && ids.includes(album.coverPhotoId)) {
        await db.albums.update([userId, tripId] as never, {
          coverPhotoId: null,
          coverUpdatedAt: new Date().toISOString(),
          coverPending: false,
        })
        await db.deviceCovers.delete([userId, tripId] as never)
      }
    })
    kickSync()
  })
}

export async function getFull(photoId: string): Promise<Blob | null> {
  try {
    return (await deviceDb().photoFiles.get(photoId))?.blob ?? null
  } catch {
    return null
  }
}

/**
 * Sets the album cover and copies it into your own trip cover; null clears both (AC-20).
 * The change is queued, so it reaches every device (spec 0022, AC-21), and it works offline (AC-27).
 */
export async function setAlbumCover(userId: string, trip: TripFacts, photoId: string | null): Promise<void> {
  await fail(async () => {
    const db = deviceDb()
    const full = photoId ? (await db.photoFiles.get(photoId))?.blob : undefined
    await ensureAlbum(userId, trip)
    const stamp = new Date().toISOString()
    await db.transaction('rw', ['albums', 'deviceCovers', 'photoOutbox'], async () => {
      const before = (await db.albums.get([userId, trip.id] as never))?.coverPhotoId ?? null
      await db.albums.update([userId, trip.id] as never, {
        coverPhotoId: photoId,
        coverUpdatedAt: stamp,
        // Only the preview is on this phone: the trip keeps its old cover until the next pull fetches the full image (AC-23, AC-27).
        coverPending: !!photoId && !full,
      })
      if (full) await db.deviceCovers.put({ userId, tripId: trip.id, blob: full, updatedAt: stamp })
      else if (!photoId) await db.deviceCovers.delete([userId, trip.id] as never)
      // One patch: setting a cover clears the old flag on the server, removing sends false for the photo that was the cover.
      const target = photoId ?? before
      if (target) await queuePatch(db, { id: target, userId, tripId: trip.id }, { isCover: photoId !== null })
    })
    kickSync()
  })
}

/**
 * "Use my own photo" for a trip cover: the photo joins the trip album and becomes
 * its cover, so it backs up and reaches your other devices like any album cover
 * (spec 0022, AC-21). Returns 'device' when it could not join the album (cloud
 * space full, or the file cannot be read for the album): it then stays on this phone only.
 */
export async function setOwnCover(userId: string, trip: TripFacts, file: File): Promise<'album' | 'device'> {
  await addPhotos({ files: [file], userId, trip, context: { day: null } })
  const db = deviceDb()
  // Added just now, or already in the album (a duplicate): either way the same file is the cover.
  const photo = await db.photos
    .where('[userId+tripId+fileName+fileSize]')
    .equals([userId, trip.id, file.name, file.size])
    .filter((p) => p.fileModified === file.lastModified)
    .first()
  if (!photo) {
    await saveDeviceCover(userId, trip.id, file)
    return 'device'
  }
  await setAlbumCover(userId, trip, photo.id)
  return 'album'
}

/**
 * "Remove my photo": clears the album cover (the photo stays in the album) and
 * the trip cover copied from it, on every device. A cover that only lives on this
 * phone is just deleted.
 */
export async function removeOwnCover(userId: string, trip: TripFacts): Promise<void> {
  const album = await deviceDb()
    .albums.get([userId, trip.id] as never)
    .catch(() => undefined)
  if (album?.coverPhotoId) await setAlbumCover(userId, trip, null)
  else await removeDeviceCover(userId, trip.id)
}

/** Removes one album and all its photos from this device (AC-25). */
export async function deleteAlbum(userId: string, tripId: string): Promise<void> {
  await fail(async () => {
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoFiles', 'albums', 'deviceCovers', 'photoOutbox'], async () => {
      const album = await db.albums.get([userId, tripId] as never)
      const ids = await db.photos.where('[userId+tripId]').equals([userId, tripId]).primaryKeys()
      await db.photoOutbox.bulkDelete(ids.map((id) => `upload:${id}`))
      await db.photoFiles.bulkDelete(ids)
      await db.photos.bulkDelete(ids)
      await db.albums.delete([userId, tripId] as never)
      if (album?.coverPhotoId) await db.deviceCovers.delete([userId, tripId] as never)
    })
  })
}

/** "Remove all my photos from this device" (AC-24): every photo, preview, album and album cover of this account. */
export async function removeAllForUser(userId: string): Promise<void> {
  await fail(async () => {
    const db = deviceDb()
    await db.transaction('rw', ['photos', 'photoFiles', 'albums', 'deviceCovers', 'photoOutbox'], async () => {
      await db.photoOutbox.where('userId').equals(userId).delete()
      const albums = await db.albums.where('userId').equals(userId).toArray()
      const ids = await db.photos.where('[userId+tripId]').between([userId, ''], [userId, '￿']).primaryKeys()
      await db.photoFiles.bulkDelete(ids)
      await db.photos.bulkDelete(ids)
      await db.albums.where('userId').equals(userId).delete()
      for (const a of albums) if (a.coverPhotoId) await db.deviceCovers.delete([userId, a.tripId] as never)
    })
  })
}

/** Bytes of photos saved here that the server has not counted yet: full images plus previews. */
export async function waitingBytes(userId: string): Promise<number> {
  const db = deviceDb()
  const waiting = await db.photos
    .where('[userId+tripId]')
    .between([userId, ''], [userId, '\uffff'])
    .filter((p) => p.sync !== 'ready' && p.syncError !== 'rejected')
    .toArray()
  const files = await db.photoFiles.bulkGet(waiting.map((p) => p.id))
  return waiting.reduce((sum, p, i) => sum + p.thumb.size + (files[i]?.size ?? 0), 0)
}

/** Reads from the database and follows every change; `ready` is false until the first answer, `failed` when storage is unavailable. */
export function useDeviceLive<T>(read: (() => Promise<T>) | null, deps: readonly unknown[], empty: T, known?: T) {
  // `known` is the last answer seen, so a screen already visited or preloaded draws at once.
  const [state, setState] = React.useState<{ data: T; ready: boolean; failed: boolean }>(
    known === undefined ? { data: empty, ready: false, failed: false } : { data: known, ready: true, failed: false },
  )
  React.useEffect(() => {
    if (!read) {
      setState({ data: empty, ready: false, failed: false })
      return
    }
    const sub = liveQuery(read).subscribe({
      next: (data) => setState({ data, ready: true, failed: false }),
      error: () => setState({ data: empty, ready: true, failed: true }),
    })
    return () => sub.unsubscribe()
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

const NONE: AlbumPhoto[] = []

/** The last photo list and album list read, per person (and trip). Only a head start: the live query always follows. */
const photoCache = new Map<string, AlbumPhoto[]>()
const albumsCache = new Map<string, Album[]>()
const photoKey = (userId: string, tripId: string) => `${userId}/${tripId}`

const readTripPhotos = async (userId: string, tripId: string) => {
  const rows = await deviceDb().photos.where('[userId+tripId]').equals([userId, tripId]).toArray()
  photoCache.set(photoKey(userId, tripId), rows)
  return rows
}

/** Reads a trip's photos ahead of opening its Album, so the grid is there on the first frame. */
export async function preloadTripPhotos(userId: string, tripId: string): Promise<void> {
  await readTripPhotos(userId, tripId).catch(() => undefined)
}

/** Your photos of one trip, live. */
export function useTripPhotos(userId: string | null, tripId: string) {
  return useDeviceLive(
    userId ? () => readTripPhotos(userId, tripId) : null,
    [userId, tripId],
    NONE,
    userId ? photoCache.get(photoKey(userId, tripId)) : undefined,
  )
}

/** Every album you have on this device, live. */
export function useAlbums(userId: string | null) {
  return useDeviceLive<Album[]>(
    userId
      ? async () => {
          const rows = await deviceDb().albums.where('userId').equals(userId).toArray()
          albumsCache.set(userId, rows)
          return rows
        }
      : null,
    [userId],
    [],
    userId ? albumsCache.get(userId) : undefined,
  )
}

/** The album row of one trip, live. */
export function useAlbum(userId: string | null, tripId: string) {
  return useDeviceLive<Album | null>(
    userId ? async () => (await deviceDb().albums.get([userId, tripId] as never)) ?? null : null,
    [userId, tripId],
    null,
  )
}

/** Whether this browser can keep photos at all (AC-14): a private window or turned off storage cannot. */
export function useStorageUsable(): boolean {
  const [usable, setUsable] = React.useState(true)
  React.useEffect(() => {
    let live = true
    deviceDb()
      .photos.count()
      .then(() => live && setUsable(true))
      .catch(() => live && setUsable(false))
    return () => {
      live = false
    }
  }, [])
  return usable
}

/** The numbers for the storage line (AC-13). Reads again whenever `refreshKey` changes. */
export function useStorageFacts(count: number, refreshKey: unknown): StorageFacts {
  const [facts, setFacts] = React.useState<Omit<StorageFacts, 'count'>>({ used: null, quota: null, persisted: null })
  React.useEffect(() => {
    let live = true
    void (async () => {
      const s = navigator.storage
      const [est, persisted] = await Promise.all([
        s?.estimate?.().catch(() => undefined),
        s?.persisted?.().catch(() => undefined),
      ])
      if (live) setFacts({ used: est?.usage ?? null, quota: est?.quota ?? null, persisted: persisted ?? null })
    })()
    return () => {
      live = false
    }
  }, [count, refreshKey])
  return { count, ...facts }
}

/** A temporary link to a blob, made while `active` and released after (AC-28). */
export function useBlobUrl(blob: Blob | null | undefined, active = true): string | null {
  const [url, setUrl] = React.useState<string | null>(null)
  // Before the paint, so a tile that is ready never shows empty for a frame.
  React.useLayoutEffect(() => {
    if (!blob || !active) return setUrl(null)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob, active])
  return url
}

/** True when this browser can hand a photo file to the phone's share sheet (AC-19). */
export function canShareFiles(): boolean {
  try {
    return (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File([new Blob()], 'a.jpg', { type: 'image/jpeg' })] })
    )
  } catch {
    return false
  }
}

/**
 * Shares one photo through the share sheet, or saves a copy to downloads where
 * the browser cannot share files. The photo leaves the device only here, by
 * your choice, one photo at a time (AC-19).
 */
export async function sharePhoto(
  photo: Pick<AlbumPhoto, 'id' | 'fileName'>,
  jpgFileName: string,
): Promise<'shared' | 'saved' | 'cancelled' | 'missing'> {
  const blob = await getFull(photo.id)
  if (!blob) return 'missing'
  const file = new File([blob], jpgFileName, { type: 'image/jpeg' })
  if (canShareFiles() && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = jpgFileName
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'saved'
}
