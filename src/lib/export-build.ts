import { downloadZip } from 'client-zip'
import {
  buildCaptionsTxt,
  buildIndexHtml,
  buildManifest,
  describePart,
  makeLinkLookup,
  partZipName,
  photoPath,
  textFileNames,
  topFolder,
  zipDate,
  type ExportPhoto,
  type PlannedPart,
} from './export-rules.js'

/**
 * Builds one part of an album export as a ZIP (spec 0017). No database and no
 * page here: the stored images come in through `read`, so the build can be
 * tested alone. This file imports no API client, so nothing can reach the
 * server (AC-20).
 */

export const EXPORT_NO_ROOM =
  'Not enough room to build this part on this device. Free up space or close other tabs and try again.'
export const EXPORT_FAILED = "Couldn't build this part. Try again."

/** Why a build stopped: you pressed Cancel, or the browser ran out of room or failed. */
export class ExportError extends Error {
  readonly kind: 'cancelled' | 'room' | 'failed'
  constructor(kind: 'cancelled' | 'room' | 'failed', message: string) {
    super(message)
    this.kind = kind
  }
}

export interface ExportAlbumFacts {
  tripName: string
  startDay: string
  endDay: string
  coverPhotoId: string | null
}

/** What the sheet shows before anything is built. The photo list is read once, when the sheet opens (AC-19). */
export interface ExportPlan {
  userId: string
  tripId: string
  album: ExportAlbumFacts
  photos: ExportPhoto[]
  parts: PlannedPart[]
}

/** True for what a browser throws when it runs out of memory or storage. */
function isRoomError(e: unknown): boolean {
  if (e instanceof RangeError) return true
  if (!(e instanceof Error)) return false
  if (e.name === 'QuotaExceededError') return true
  const inner = (e as { inner?: unknown }).inner
  return inner instanceof Error && inner.name === 'QuotaExceededError'
}

export interface BuildOptions {
  /** Link titles by item or booking id, from the saved trip data; empty when unknown (AC-9). */
  titles?: ReadonlyMap<string, string>
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  /** Reads one stored image, or null when it is missing or cannot be read (AC-17). */
  read: (photoId: string) => Promise<Blob | null>
  now?: () => Date
}

export interface BuiltPart {
  blob: Blob
  fileName: string
  /** Original names of photos left out because their image could not be read (AC-17). */
  skipped: string[]
}

/**
 * Builds one part (AC-13). Photos are read one at a time and handed to the zip
 * as they come, so only the finished file is held in memory. Stopping or a
 * failure leaves nothing: the caller gets an error and no file (AC-18).
 */
export async function buildPart(plan: ExportPlan, part: PlannedPart, options: BuildOptions): Promise<BuiltPart> {
  const { titles = new Map<string, string>(), signal, onProgress, read, now = () => new Date() } = options
  const top = topFolder(plan.album.tripName)
  const skipped = new Set<string>()
  const skippedNames: string[] = []
  const link = makeLinkLookup(titles)

  async function* files() {
    let done = 0
    onProgress?.(0, part.count)
    for (const g of part.groups) {
      for (const e of g.entries) {
        if (signal?.aborted) throw new ExportError('cancelled', 'Cancelled')
        const blob = await read(e.photo.id)
        if (blob) {
          yield { name: `${top}/${photoPath(g, e)}`, lastModified: zipDate(e.photo), input: blob }
        } else {
          skipped.add(e.photo.id)
          skippedNames.push(e.photo.fileName)
        }
        onProgress?.(++done, part.count)
      }
    }
    // The text files come last, so they never list a photo that was left out.
    const exportedAt = now()
    const content = describePart(
      part,
      {
        tripId: plan.tripId,
        tripName: plan.album.tripName,
        startDay: plan.album.startDay,
        endDay: plan.album.endDay,
        exportedAt: exportedAt.toISOString(),
        coverPhotoId: plan.album.coverPhotoId,
      },
      link,
      skipped,
    )
    const names = textFileNames(part.number, part.of)
    yield { name: `${top}/${names.index}`, lastModified: exportedAt, input: buildIndexHtml(content) }
    yield { name: `${top}/${names.captions}`, lastModified: exportedAt, input: buildCaptionsTxt(content) }
    yield { name: `${top}/${names.manifest}`, lastModified: exportedAt, input: buildManifest(content) }
  }

  let blob: Blob
  try {
    blob = await downloadZip(files()).blob()
  } catch (e) {
    if (e instanceof ExportError) throw e
    if (signal?.aborted) throw new ExportError('cancelled', 'Cancelled')
    const room = isRoomError(e)
    throw new ExportError(room ? 'room' : 'failed', room ? EXPORT_NO_ROOM : EXPORT_FAILED)
  }
  return { blob, fileName: partZipName(plan.album.tripName, part.number, part.of), skipped: skippedNames }
}
