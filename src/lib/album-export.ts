import { deviceDb, type AlbumPhoto } from '@/lib/device-store'
import { ensureFull } from '@/lib/photo-sync'
import { type ExportAlbumFacts, type ExportPlan } from '@/lib/export-build'
import { planParts } from '@/lib/export-rules'

/**
 * Saves a trip album as ZIP files (spec 0017): the parts that need the
 * browser. Reads the device database and hands finished files to the browser.
 * A photo whose full image is not on this phone yet is downloaded first, one at
 * a time as the part builds, and one that cannot be fetched is left out like an
 * unreadable one (spec 0022, AC-20). Building a part is in `export-build.ts`.
 */

export { buildPart, EXPORT_FAILED, EXPORT_NO_ROOM, ExportError } from '@/lib/export-build'
export type { ExportAlbumFacts, ExportPlan } from '@/lib/export-build'

const SIZE_CHUNK = 50

/** Reads your photos of the trip and the stored size of each full image, then splits them into parts (AC-2, AC-10). */
export async function planExport(userId: string, tripId: string, album: ExportAlbumFacts): Promise<ExportPlan> {
  const db = deviceDb()
  const photos: AlbumPhoto[] = await db.photos.where('[userId+tripId]').equals([userId, tripId]).toArray()
  const bytes = new Map<string, number>()
  for (let i = 0; i < photos.length; i += SIZE_CHUNK) {
    const ids = photos.slice(i, i + SIZE_CHUNK).map((p) => p.id)
    const rows = await db.photoFiles.bulkGet(ids)
    rows.forEach((row, at) => bytes.set(ids[at]!, row?.size ?? photos[i + at]?.fullBytes ?? 0))
  }
  return { userId, tripId, album, photos, parts: planParts(photos, bytes, album.startDay, album.endDay) }
}

/** One full image: from this phone, else downloaded and kept. Null when it is missing or cannot be fetched (AC-17). */
export async function readImage(photoId: string): Promise<Blob | null> {
  return ensureFull(photoId)
}

/** Hands a finished file to the browser as a download, and releases the temporary link a minute later (AC-13). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Remembers that the album was exported (AC-15). */
export async function markExported(userId: string, tripId: string, at: Date = new Date()): Promise<void> {
  await deviceDb().albums.update([userId, tripId] as never, { lastExportedAt: at.toISOString() })
}
