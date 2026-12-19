/** The parts of an outbox row the rules read. The real row (`OutboxRow`) has more. */
export interface RuleRow {
  seq: number
  photoId: string
  tripId: string
  kind: 'upload' | 'patch' | 'delete'
  nextTry: number
  blocked: boolean
}

/**
 * The plain rules of album photo sync (spec 0022): when to retry, which change
 * goes next, how much room is left and what to say about it. No browser calls,
 * so each rule is tested on its own.
 */

/** Uploads run two at a time (AC-3). */
export const UPLOAD_LANES = 2
const FIRST_WAIT_MS = 2_000
const LONGEST_WAIT_MS = 5 * 60_000

/** How long to wait after the nth failure in a row: 2s, 4s, 8s ... up to 5 minutes (AC-3). */
export function backoffMs(tries: number): number {
  return Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** Math.max(0, tries - 1))
}

/**
 * The changes to start now. A photo's changes run strictly in order, one at a
 * time, so an edit never beats the upload it follows and a delete is last. A
 * change that must wait (retry time, full space) holds back the ones behind it.
 * Edits and deletes go before uploads; uploads go newest trip first (AC-3).
 * `tripRank` is larger for a newer trip.
 */
export function pickRunnable<T extends RuleRow>(
  rows: readonly T[],
  now: number,
  busyPhotos: ReadonlySet<string>,
  tripRank: ReadonlyMap<string, number>,
): T[] {
  const first = new Map<string, T>()
  for (const r of [...rows].sort((a, b) => a.seq - b.seq)) if (!first.has(r.photoId)) first.set(r.photoId, r)
  const due = [...first.values()].filter((r) => !busyPhotos.has(r.photoId) && !r.blocked && r.nextTry <= now)
  const rank = (r: T) => tripRank.get(r.tripId) ?? 0
  return due.sort((a, b) => {
    const au = a.kind === 'upload' ? 1 : 0
    const bu = b.kind === 'upload' ? 1 : 0
    if (au !== bu) return au - bu
    if (au && rank(a) !== rank(b)) return rank(b) - rank(a)
    return a.seq - b.seq
  })
}

/** The soonest time a waiting change becomes due, or null when nothing is waiting on a timer. */
export function nextWake(rows: readonly RuleRow[], now: number): number | null {
  let soonest: number | null = null
  for (const r of rows)
    if (!r.blocked && r.nextTry > now && (soonest === null || r.nextTry < soonest)) soonest = r.nextTry
  return soonest
}

export interface Usage {
  bytes: number
  cap: number
  warnAt: number
}

/** Room left for new photos: the last known usage minus what is saved here but not yet counted by the server (AC-13, AC-15). */
export function spaceLeft(usage: Usage | null, waitingBytes: number): number | null {
  return usage ? usage.cap - usage.bytes - waitingBytes : null
}

/** True when adding is blocked altogether (AC-13). Unknown usage never blocks. */
export function isFull(left: number | null): boolean {
  return left !== null && left <= 0
}

const GB = 1024 ** 3

/** "2.4 GB" for the space line. */
export function gbText(bytes: number): string {
  const v = bytes / GB
  const text = v >= 10 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString()
  return `${text} GB`
}

/** The warning at 80% or more; nothing below it (AC-12). */
export function usageWarning(usage: Usage | null): string | null {
  if (!usage || usage.bytes < usage.warnAt) return null
  return `You've used ${gbText(usage.bytes)} of ${gbText(usage.cap)}`
}

export const WARNING_HINT = 'Delete photos or save the album to a file to make room.'
export const FULL_TEXT = 'Your cloud space is full. Delete photos to add more.'

export const waitingText = (n: number) => (n === 1 ? '1 waiting to upload' : `${n} waiting to upload`)

/** After this many failures in a row an upload counts as stuck, and the album says so instead of only "waiting". */
export const STUCK_TRIES = 3

/** Shown under the grid while uploads keep failing with a signal (for example storage refusing them). */
export const STUCK_TEXT = "Uploads keep failing. They'll retry on their own, and your photos stay safe on this device."

export const DELETE_BODY = "It will be removed from all your devices and can't be brought back."

/** What the viewer says about one photo (AC-3, AC-15). */
export function backupLabel(p: { sync?: 'local' | 'ready'; syncError?: 'quota' | 'rejected' | null }): string {
  if (p.sync === 'ready') return 'Backed up'
  if (p.syncError === 'quota') return 'Not backed up, cloud space full'
  if (p.syncError === 'rejected') return 'Not backed up'
  return 'Waiting to upload'
}

/** Summary line for a batch that stopped at the space limit (AC-13). */
export function quotaSummary(added: number, notAdded: number): string {
  return `Your cloud space is full. Added ${added}, ${notAdded} not added.`
}

// ---------------------------------------------------------------------------
// Album cover (spec 0022, AC-21 to AC-27)
// ---------------------------------------------------------------------------

/** What a pulled record says about the cover. */
export interface CoverView {
  id: string
  isCover: boolean
  updatedAt: string
  cursor: number
}

/** The part of a device album the cover rules read. */
export interface CoverOwn {
  pointer: string | null
  /** When the pointer last changed; absent for a cover that was never sent. */
  changedAt: string | null | undefined
}

export type CoverAction =
  | { kind: 'none' }
  | { kind: 'set'; photoId: string; updatedAt: string }
  | { kind: 'clear'; photoId: string; updatedAt: string }

/** The cover when a race left several flagged: newest `updatedAt`, a tie goes to the higher cursor (AC-22). */
export function pickCover<T extends CoverView>(views: readonly T[]): T | null {
  let best: T | null = null
  for (const v of views) {
    if (!v.isCover) continue
    if (!best || v.updatedAt > best.updatedAt || (v.updatedAt === best.updatedAt && v.cursor > best.cursor)) best = v
  }
  return best
}

/** True when a synced change is newer than what this phone holds; with nothing held, any change is (AC-24). */
export function isNewerThan(updatedAt: string, held: string | null | undefined): boolean {
  return !held || updatedAt > held
}

/** True when a cover change made here is still waiting to be sent for this trip (AC-27). */
export function coverChangeWaiting(
  rows: readonly { kind: string; tripId: string; payload: Record<string, unknown> | null }[],
  tripId: string,
): boolean {
  return rows.some((r) => r.kind === 'patch' && r.tripId === tripId && r.payload !== null && 'isCover' in r.payload)
}

/**
 * What a pull does to one album's cover (AC-23, AC-25, AC-27). `views` are the
 * ready records of that trip in the pull. A cover change waiting to be sent is
 * never undone. A record that stopped being the cover clears it only when this
 * phone's cover was already sent once (`changedAt` known), so a cover chosen
 * before cover sync is not cleared by an unrelated edit from another phone.
 */
export function decideCover(own: CoverOwn, views: readonly CoverView[], waiting: boolean): CoverAction {
  if (waiting) return { kind: 'none' }
  const best = pickCover(views)
  if (
    best &&
    isNewerThan(best.updatedAt, own.changedAt) &&
    (best.id !== own.pointer || own.changedAt !== best.updatedAt)
  ) {
    return { kind: 'set', photoId: best.id, updatedAt: best.updatedAt }
  }
  if (!best && own.pointer && own.changedAt) {
    const cleared = views.find((v) => v.id === own.pointer && !v.isCover)
    if (cleared && isNewerThan(cleared.updatedAt, own.changedAt))
      return { kind: 'clear', photoId: cleared.id, updatedAt: cleared.updatedAt }
  }
  return { kind: 'none' }
}

/** Albums whose cover was chosen before cover sync and still has to be sent once (AC-26). */
export function coversToSend<T extends { coverPhotoId: string | null; coverUpdatedAt?: string }>(
  albums: readonly T[],
): T[] {
  return albums.filter((a) => a.coverPhotoId && !a.coverUpdatedAt)
}
