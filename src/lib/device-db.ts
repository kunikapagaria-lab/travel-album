import { useQuery } from '@tanstack/react-query'
import { liveQuery } from 'dexie'
import { deviceDb } from '@/lib/device-store'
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

/** Shrinks a picked photo to at most 2560px on its longest side, as JPEG (AC-5). */
export async function resizePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new DeviceStorageError("That file isn't a photo this browser can open")
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
      return await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY })
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', QUALITY),
    )
  } finally {
    bitmap.close()
  }
}

let persistAsked = false
/** Asks the browser to keep this storage, once, when the first personal photo is saved. */
function askPersist() {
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
}

export async function removeDeviceCover(userId: string, tripId: string): Promise<void> {
  await deviceDb().deviceCovers.delete([userId, tripId] as never)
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

/** A blob row from the device as an object URL that follows changes live; null while absent. */
function useDeviceBlobUrl(read: (() => Promise<Blob | undefined>) | null, deps: readonly unknown[]): string | null {
  const [url, setUrl] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!read) {
      setUrl(null)
      return
    }
    let current: string | null = null
    const sub = liveQuery(read).subscribe({
      next: (blob) => {
        if (current) URL.revokeObjectURL(current)
        current = blob ? URL.createObjectURL(blob) : null
        setUrl(current)
      },
      // Storage unavailable (private window, cleared): behave as if there is no photo (AC-25).
      error: () => setUrl(null),
    })
    return () => {
      sub.unsubscribe()
      if (current) URL.revokeObjectURL(current)
    }
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return url
}

/** Your own cover photo for a trip on this device, as a URL. */
export function useDeviceCoverUrl(tripId: string | null): string | null {
  const userId = useUserId()
  const ready = userId && tripId
  return useDeviceBlobUrl(
    ready ? async () => (await deviceDb().deviceCovers.get([userId, tripId] as never))?.blob : null,
    [userId, tripId],
  )
}

/** Your own opening screen background on this device, as a URL. */
export function useOpeningBackgroundUrl(): string | null {
  const userId = useUserId()
  return useDeviceBlobUrl(
    userId ? async () => (await deviceDb().deviceSettings.get([userId, 'openingBackground'] as never))?.blob : null,
    [userId],
  )
}
