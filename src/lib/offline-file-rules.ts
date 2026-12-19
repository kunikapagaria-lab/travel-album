import { addDays } from '../../shared/time.js'
import type { AttachmentView, BookingView } from '../../shared/schema/booking-api.js'

/**
 * The rules for ticket files saved on the phone (spec 0011, AC-17 to AC-20).
 * Pure, so tests can check them without a browser; offline-files.ts does the
 * downloading, cleaning and reading.
 */

/** How far ahead a trip's files download (AC-17). */
export const AHEAD_DAYS = 30
/** How long files stay after a trip's last day (AC-20). */
export const KEEP_DAYS = 7

type TripDays = { id: string; startDay: string; endDay: string }

/** The day after which a trip's saved files are removed: its last day plus 7 (AC-20). */
export function keepUntilFor(endDay: string): string {
  return addDays(endDay, KEEP_DAYS)
}

/** Ongoing, or starting within the next 30 days (AC-17). `today` comes from todayIst, as on the Today view. */
export function wantsFiles(trip: Omit<TripDays, 'id'>, today: string): boolean {
  return trip.endDay >= today && trip.startDay <= addDays(today, AHEAD_DAYS)
}

/** The trip ended more than 7 days ago, so its files are no longer kept (AC-18, AC-20). */
export function pastCleanup(endDay: string, today: string): boolean {
  return keepUntilFor(endDay) < today
}

export type FileJob = { tripId: string; bookingId: string; attachment: AttachmentView; keepUntil: string }

/**
 * The files still to download, nearest trip first (AC-17): every attachment of
 * every booking in a trip that wants files, minus the ones already saved.
 * Trips without bookings on the phone yet are skipped until a sync brings them.
 */
export function downloadQueue(
  trips: readonly TripDays[],
  bookingsOf: (tripId: string) => readonly BookingView[] | undefined,
  saved: ReadonlySet<string>,
  today: string,
): FileJob[] {
  const jobs: FileJob[] = []
  const ordered = trips.filter((t) => wantsFiles(t, today)).sort((a, b) => a.startDay.localeCompare(b.startDay))
  for (const t of ordered) {
    const keepUntil = keepUntilFor(t.endDay)
    for (const b of bookingsOf(t.id) ?? []) {
      for (const a of b.attachments)
        if (!saved.has(a.id)) jobs.push({ tripId: t.id, bookingId: b.id, attachment: a, keepUntil })
    }
  }
  return jobs
}

/** Attachment ids that still exist in a trip's bookings, for removing files deleted from a booking (AC-20). */
export function attachmentIds(bookings: readonly BookingView[]): Set<string> {
  return new Set(bookings.flatMap((b) => b.attachments.map((a) => a.id)))
}

/**
 * What a file row says about the phone copy (AC-18):
 * - `saved`: "Saved offline", opens with no signal.
 * - `not-saved`: "Not saved offline" (download failed, out of space, or the trip is past cleanup).
 * - `unavailable`: offline and not on the phone, "Not available offline"; it can't open.
 * - `null`: online and nothing to say yet (not due to download, or still downloading).
 */
export type FileMark = 'saved' | 'not-saved' | 'unavailable' | null

/** Same as device-store's FileState; kept here so this file stays free of Dexie (tests run it in Node). */
export type FileState = 'saved' | 'failed' | 'skipped'

export function fileMark(state: FileState | undefined, opts: { online: boolean; pastCleanup: boolean }): FileMark {
  if (state === 'saved') return 'saved'
  if (!opts.online) return 'unavailable'
  if (state === 'failed' || state === 'skipped' || opts.pastCleanup) return 'not-saved'
  return null
}

/** How the in app viewer shows a file (AC-17): images and PDFs inline, anything else only as a download. */
export function viewerKind(contentType: string): 'image' | 'pdf' | 'download' {
  // HEIC shows only where the browser can decode it; the viewer falls back to the download button.
  if (contentType.startsWith('image/')) return 'image'
  if (contentType === 'application/pdf') return 'pdf'
  return 'download'
}
