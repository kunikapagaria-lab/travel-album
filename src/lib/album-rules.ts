import { dayRange, formatDayLabel } from '../../shared/time.js'

/**
 * The plain rules of the trip album (spec 0016). Nothing here touches the
 * browser or the database, so every rule can be tested alone.
 */

/** What the rules need to know about a photo; an `AlbumPhoto` fits. */
export interface RulePhoto {
  id: string
  day: string | null
  sortKey: number
  favorite: boolean
}

export const MAX_BATCH = 100
export const MAX_FILE_BYTES = 50 * 1024 * 1024
export const MAX_CAPTION = 500
export const FULL_SIDE = 2560
export const THUMB_SIDE = 480
const KEY_STEP = 1000

const pad = (n: number) => String(n).padStart(2, '0')

/** A Date's local clock as `YYYY-MM-DDTHH:mm:ss`, with no time zone (AC-9). */
export function wallTime(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** A date read from a photo (`2026:03:02 10:15:00` or a Date) as `YYYY-MM-DDTHH:mm:ss`; null when empty or nonsense. */
export function parseExifDate(value: unknown): string | null {
  if (value instanceof Date) return wallTime(value)
  if (typeof value !== 'string') return null
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value.trim())
  if (!m) return null
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number) as [number, number, number, number, number, number]
  if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`
}

/** The local calendar day of a file's modified time, or null when the browser gave none. */
export function modifiedDay(ms: number): string | null {
  if (!Number.isFinite(ms) || ms <= 0) return null
  return wallTime(new Date(ms))?.slice(0, 10) ?? null
}

/** Where a photo files: the day you added it from, else the date taken, else the file's date, else nowhere (AC-9). */
export function choosePhotoDay(input: {
  contextDay: string | null
  takenAt: string | null
  fileModified: number
}): string | null {
  return input.contextDay ?? input.takenAt?.slice(0, 10) ?? modifiedDay(input.fileModified)
}

/** Time taken as a plain number, used only to put photos in order. */
export function takenMs(takenAt: string): number {
  return Date.parse(`${takenAt}Z`)
}

/** The order number of a new photo: the time taken, else the time added plus its place in the batch. */
export function newSortKey(takenAt: string | null, addedAtMs: number, indexInBatch: number): number {
  return takenAt ? takenMs(takenAt) : addedAtMs + indexInBatch
}

/** The order number for a photo that goes to the end of a day. */
export function endSortKey(keys: readonly number[], fallback: number): number {
  return keys.length ? Math.max(...keys) + KEY_STEP : fallback
}

/**
 * A number between two neighbours for a dragged photo. `renumber` means the
 * gap ran out, so the whole day should be renumbered in steps of 1000 first.
 */
export function keyBetween(before: number | null, after: number | null): { key: number; renumber: boolean } {
  if (before === null && after === null) return { key: KEY_STEP, renumber: false }
  if (before === null) return { key: (after as number) - KEY_STEP, renumber: false }
  if (after === null) return { key: before + KEY_STEP, renumber: false }
  if (after - before < 1) return { key: before, renumber: true }
  return { key: (before + after) / 2, renumber: false }
}

export function comparePhotos(a: Pick<RulePhoto, 'sortKey' | 'id'>, b: Pick<RulePhoto, 'sortKey' | 'id'>): number {
  return a.sortKey - b.sortKey || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export interface FileFacts {
  fileName: string
  fileSize: number
  fileModified: number
}

/** The same file picked again: same name, size and modified time (AC-12). */
export function isDuplicate(existing: readonly FileFacts[], file: FileFacts): boolean {
  return existing.some(
    (e) => e.fileName === file.fileName && e.fileSize === file.fileSize && e.fileModified === file.fileModified,
  )
}

export type PickCheck = { ok: true } | { ok: false; message: string }

/** AC-8: a pick over 100 adds nothing. */
export function checkPick(count: number): PickCheck {
  return count > MAX_BATCH ? { ok: false, message: `Pick up to ${MAX_BATCH} photos at a time` } : { ok: true }
}

export const isTooLarge = (size: number) => size > MAX_FILE_BYTES

/** Keeps a caption to the limit, trimmed. */
export function cleanCaption(text: string): string {
  return text.trim().slice(0, MAX_CAPTION)
}

export interface DaySection<T extends RulePhoto = RulePhoto> {
  day: string
  /** Day 1 is the trip's first day. */
  number: number
  photos: T[]
}

export interface Sections<T extends RulePhoto = RulePhoto> {
  outside: T[]
  days: DaySection<T>[]
}

/**
 * Groups photos for the page (AC-3): "Not on a trip day" first, then one
 * section per trip day in date order. With `favoritesOnly`, only favorites
 * show and empty days are left out.
 */
export function groupSections<T extends RulePhoto>(
  photos: readonly T[],
  startDay: string,
  endDay: string,
  favoritesOnly = false,
): Sections<T> {
  const days = dayRange(startDay, endDay)
  const inTrip = new Set(days)
  const shown = favoritesOnly ? photos.filter((p) => p.favorite) : photos
  const byDay = new Map<string, T[]>()
  const outside: T[] = []
  for (const p of shown) {
    if (p.day && inTrip.has(p.day)) byDay.set(p.day, [...(byDay.get(p.day) ?? []), p])
    else outside.push(p)
  }
  outside.sort(comparePhotos)
  const sections = days.map((day, i) => ({ day, number: i + 1, photos: (byDay.get(day) ?? []).sort(comparePhotos) }))
  return { outside, days: favoritesOnly ? sections.filter((s) => s.photos.length) : sections }
}

/** "Day 3, Wed 12 Mar". */
export function dayHeading(number: number, day: string): string {
  return `Day ${number}, ${formatDayLabel(day)}`
}

/** The photos in the order the viewer swipes through them: outside first, then each day. */
export function viewOrder<T extends RulePhoto>(sections: Sections<T>): T[] {
  return [...sections.outside, ...sections.days.flatMap((s) => s.photos)]
}

/** Every photo on a day with the same key can be told apart; used when a day must be renumbered. */
export function renumbered(photos: readonly RulePhoto[]): Map<string, number> {
  return new Map([...photos].sort(comparePhotos).map((p, i) => [p.id, (i + 1) * KEY_STEP]))
}

/** A day span (an item or booking) covers a day: an item with no day covers none. */
export function coversDay(span: { startDay: string | null; endDay: string | null }, day: string | null): boolean {
  if (!day || !span.startDay) return false
  return day >= span.startDay && day <= (span.endDay ?? span.startDay)
}

export interface LinkOption {
  kind: 'item' | 'booking'
  id: string
  title: string
  startDay: string | null
  endDay: string | null
}

/** AC-16: the items and bookings a photo on this day may attach to. */
export function attachChoices(options: readonly LinkOption[], day: string | null): LinkOption[] {
  return options.filter((o) => coversDay(o, day))
}

export interface PhotoLink {
  itemId: string | null
  bookingId: string | null
}

/** After moving to `day`: the link stays only when the item or booking covers the new day. */
export function linkAfterMove(link: PhotoLink, options: readonly LinkOption[], day: string | null): PhotoLink {
  const current = options.find((o) => (o.kind === 'item' ? o.id === link.itemId : o.id === link.bookingId))
  return current && coversDay(current, day) ? link : { itemId: null, bookingId: null }
}

/** The image to show for an album with no chosen cover (AC-20): the first favorite, else the first photo. */
export function defaultCover<T extends Pick<RulePhoto, 'favorite' | 'sortKey' | 'id'>>(photos: readonly T[]): T | null {
  const sorted = [...photos].sort(comparePhotos)
  return sorted.find((p) => p.favorite) ?? sorted[0] ?? null
}

/** The file name offered when you share or save a copy: the original name with `.jpg`. */
export function jpgName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, '').trim()
  return `${base || 'photo'}.jpg`
}

export interface StorageFacts {
  count: number
  used: number | null
  quota: number | null
  persisted: boolean | null
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** AC-13: "124 photos on this device, 86 MB of about 4 GB used", plus whether the browser will keep them. */
export function storageLine(f: StorageFacts): { size: string; protection: string | null } {
  const photos = `${f.count} ${f.count === 1 ? 'photo' : 'photos'} on this device`
  const size =
    f.used !== null && f.quota !== null && f.quota > 0
      ? `${photos}, ${formatBytes(f.used)} of about ${formatBytes(f.quota)} used`
      : photos
  const protection =
    f.persisted === null ? null : f.persisted ? 'Storage is protected' : 'Not protected: your browser may clear it'
  return { size, protection }
}

/** Adds up a batch for the summary (AC-11). */
export interface BatchResult {
  added: number
  duplicates: number
  unreadable: { name: string; reason: string }[]
  /** Photos not tried because storage filled up. */
  notAdded: number
  stoppedFull: boolean
  stoppedByUser: boolean
  /** The batch stopped because the account's cloud space is full (spec 0022, AC-13). */
  stoppedQuota?: boolean
}

export function summaryText(r: BatchResult): string {
  if (r.stoppedQuota) return `Your cloud space is full. Added ${r.added}, ${r.notAdded} not added.`
  if (r.stoppedFull) return `Storage is full. Added ${r.added}, ${r.notAdded} not added.`
  const parts = [`Added ${r.added}`]
  if (r.duplicates) parts.push(`skipped ${r.duplicates} ${r.duplicates === 1 ? 'duplicate' : 'duplicates'}`)
  if (r.unreadable.length) parts.push(`${r.unreadable.length} couldn't be read`)
  if (r.stoppedByUser && r.notAdded) parts.push(`${r.notAdded} not added`)
  return parts.join(', ')
}

/** True when the summary needs to stay on screen rather than pass as a toast. */
export const needsDetails = (r: BatchResult) =>
  r.duplicates > 0 ||
  r.unreadable.length > 0 ||
  r.stoppedFull ||
  r.stoppedQuota === true ||
  (r.stoppedByUser && r.notAdded > 0)
