import { useQuery } from '@tanstack/react-query'
import { liveQuery } from 'dexie'
import { deviceDb } from '@/lib/device-store'
import { kickSync, queuePatch } from '@/lib/photo-outbox'
import * as React from 'react'
import { sessionQuery } from '@/lib/session'

/**
 * Photos that stay on this device (spec 0008, slice 4): your own trip covers
 * and your opening screen background. Stored in IndexedDB through Dexie and
 * never sent to the server: nothing here imports the API client. Rows are
 * keyed by account, so a second account on the same phone never sees them.
 */

export type { DeviceCover, DeviceSetting, DeviceSettingKey } from '@/lib/device-store'

/** Thrown when the browser won't store the photo (storage full, a private window, IndexedDB off). */
export class DeviceStorageError extends Error {}

export const DEVICE_SAVE_FAILED = "Couldn't save the photo on this device"

const MAX_SIDE = 2560
const QUALITY = 0.85

/** Draws a decoded photo at most `maxSide` px on its longest side and encodes it as JPEG. The caller closes the bitmap. */
export async function encodeJpeg(
  bitmap: ImageBitmap,
  maxSide: number,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
    return { blob: await canvas.convertToBlob({ type: 'image/jpeg', quality }), width, height }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((x) => (x ? resolve(x) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  )
  return { blob, width, height }
}

/** Shrinks a picked photo to at most 2560px on its longest side, as JPEG (AC-5). */
export async function resizePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new DeviceStorageError("That file isn't a photo this browser can open")
  }
  try {
    return (await encodeJpeg(bitmap, MAX_SIDE, QUALITY)).blob
  } finally {
    bitmap.close()
  }
}

let persistAsked = false
/** Asks the browser to keep this storage, once, when the first personal photo is saved. */
export function askPersist() {
  if (persistAsked) return
  persistAsked = true
  void navigator.storage?.persist?.().catch(() => undefined)
}

async function write(run: () => Promise<unknown>): Promise<void> {
  try {
    await run()
    askPersist()
  } catch (e) {
    if (e instanceof DeviceStorageError) throw e
    throw new DeviceStorageError(DEVICE_SAVE_FAILED)
  }
}

const now = () => new Date().toISOString()

export async function saveDeviceCover(userId: string, tripId: string, file: Blob): Promise<void> {
  const blob = await resizePhoto(file)
  await write(() => deviceDb().deviceCovers.put({ userId, tripId, blob, updatedAt: now() }))
  await clearAlbumCover(userId, tripId)
}

export async function removeDeviceCover(userId: string, tripId: string): Promise<void> {
  await deviceDb().deviceCovers.delete([userId, tripId] as never)
  await clearAlbumCover(userId, tripId)
}

export async function saveOpeningBackground(userId: string, file: Blob): Promise<void> {
  const blob = await resizePhoto(file)
  await write(() => deviceDb().deviceSettings.put({ userId, key: 'openingBackground', blob, updatedAt: now() }))
}

export async function removeOpeningBackground(userId: string): Promise<void> {
  await deviceDb().deviceSettings.delete([userId, 'openingBackground'] as never)
}

/** Drops your own covers for trips no longer in your list (left, removed, deleted). */
export async function pruneDeviceCovers(userId: string, keepTripIds: readonly string[]): Promise<void> {
  const keep = new Set(keepTripIds)
  try {
    await deviceDb()
      .deviceCovers.where('userId')
      .equals(userId)
      .filter((c) => !keep.has(c.tripId))
      .delete()
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

/** The signed in person's id, for keying device rows. */
export function useUserId(): string | null {
  const { data } = useQuery(sessionQuery)
  return data?.user?.id ?? null
}

interface BlobRow {
  blob: Blob
  updatedAt: string
}

/**
 * Object URLs of your own photos, kept for the whole session. A cover reads its photo
 * from the phone's database, which answers a moment after the first paint; without
 * this the place photo painted first and the own photo replaced it on every open, and
 * a new object URL each time made the image load and fade in again. With it a photo
 * seen once is there on the first paint, with the same URL. A null entry means "known
 * to have no photo".
 */
const urlCache = new Map<string, { stamp: string; url: string } | null>()
/** Accounts whose own photos were all read once (`preloadDevicePhotos`): a missing key then means "no photo". */
const loadedUsers = new Set<string>()
const subscribers = new Set<() => void>()

/** Stores what the database says for one key. Returns true when the URL changed. */
function setCached(key: string, row: BlobRow | undefined): boolean {
  const old = urlCache.get(key)
  if (!row) {
    if (old === null) return false
    if (old) URL.revokeObjectURL(old.url)
    urlCache.set(key, null)
    return true
  }
  const stamp = `${row.updatedAt}:${row.blob.size}`
  if (old?.stamp === stamp) return false
  if (old) URL.revokeObjectURL(old.url)
  urlCache.set(key, { stamp, url: URL.createObjectURL(row.blob) })
  return true
}

const coverKey = (userId: string, tripId: string) => `cover:${userId}:${tripId}`
const backgroundKey = (userId: string) => `background:${userId}`

/** `undefined` while it is not known yet, `null` when there is no photo. */
function cachedUrl(userId: string | null, key: string | null): string | null | undefined {
  if (!userId || !key) return null
  if (urlCache.has(key)) return urlCache.get(key)?.url ?? null
  return loadedUsers.has(userId) ? null : undefined
}

/** Reads every own cover and the opening background once, so screens draw them on the first paint. */
export async function preloadDevicePhotos(userId: string): Promise<void> {
  if (loadedUsers.has(userId)) return
  try {
    const db = deviceDb()
    const [covers, background] = await Promise.all([
      db.deviceCovers.where('userId').equals(userId).toArray(),
      db.deviceSettings.get([userId, 'openingBackground'] as never),
    ])
    for (const c of covers) setCached(coverKey(userId, c.tripId), c)
    if (background) setCached(backgroundKey(userId), background)
    loadedUsers.add(userId)
    for (const notify of subscribers) notify()
  } catch {
    // Storage unavailable: each screen reads its own photo as before.
  }
}

/** A blob row from the device as an object URL that follows changes live. */
function useDeviceBlobUrl(
  userId: string | null,
  key: string | null,
  read: (() => Promise<BlobRow | undefined>) | null,
): string | null | undefined {
  const [, bump] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => {
    subscribers.add(bump)
    return () => void subscribers.delete(bump)
  }, [])
  React.useEffect(() => {
    if (!read || !key) return
    const sub = liveQuery(read).subscribe({
      next: (row) => {
        if (setCached(key, row)) for (const notify of subscribers) notify()
        else bump()
      },
      // Storage unavailable (private window, cleared): behave as if there is no photo (AC-25).
      error: () => {
        if (!urlCache.has(key)) urlCache.set(key, null)
        bump()
      },
    })
    return () => sub.unsubscribe()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return cachedUrl(userId, key)
}

/** Your own cover photo for a trip on this device, as a URL. `undefined` until it is known, so a screen can wait instead of flashing the place photo. */
export function useDeviceCoverUrl(tripId: string | null): string | null | undefined {
  const userId = useUserId()
  const ready = userId && tripId
  return useDeviceBlobUrl(
    userId,
    ready ? coverKey(userId, tripId) : null,
    ready ? async () => (await deviceDb().deviceCovers.get([userId, tripId] as never)) ?? undefined : null,
  )
}

/** Your own opening screen background on this device, as a URL. */
export function useOpeningBackgroundUrl(): string | null {
  const userId = useUserId()
  return (
    useDeviceBlobUrl(
      userId,
      userId ? backgroundKey(userId) : null,
      userId
        ? async () => (await deviceDb().deviceSettings.get([userId, 'openingBackground'] as never)) ?? undefined
        : null,
    ) ?? null
  )
}

/**
 * Your own trip cover and the album cover are one slot (spec 0016, AC-20): setting or removing one by hand clears the album's choice.
 * The clear is stamped and queued like any cover change, so the server and your other devices drop the old album cover too (spec 0022, AC-21, AC-25).
 */
async function clearAlbumCover(userId: string, tripId: string): Promise<void> {
  try {
    const db = deviceDb()
    const key = [userId, tripId] as never
    await db.transaction('rw', ['albums', 'photoOutbox'], async () => {
      const old = (await db.albums.get(key))?.coverPhotoId
      if (!old) return
      await db.albums.update(key, { coverPhotoId: null, coverUpdatedAt: now(), coverPending: false })
      await queuePatch(db, { id: old, userId, tripId }, { isCover: false })
    })
    kickSync()
  } catch {
    // No album yet, or storage unavailable: nothing to clear.
  }
}
