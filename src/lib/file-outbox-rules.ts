import { BOOKING_NOT_FOUND, FILE_ID_TAKEN, TRIP_NOT_FOUND } from '../../shared/errors.js'
import { backoffMs } from './photo-sync-rules.js'

/**
 * The plain rules of ticket files waiting on the phone (spec 0029): which file
 * goes next, when to try again and what an answer from the server means. No
 * browser calls, so each rule is tested on its own.
 */

/** After this many failed tries in a row the file stops and shows Retry. */
export const FILE_STUCK_TRIES = 5

/** The parts of a waiting file the rules read. */
export interface FileRuleRow {
  id: string
  tripId: string
  createdAt: number
  state: 'waiting' | 'failed'
  /** Epoch ms: not before this time. */
  nextTry: number
}

/**
 * The file to send now: the oldest one that is due, whose trip has no change
 * still waiting (the booking may not exist on the server yet), and only when
 * nothing else is uploading (one at a time, so a slow signal is not shared).
 */
export function pickNextFile<T extends FileRuleRow>(
  rows: readonly T[],
  now: number,
  tripsWithWaitingChanges: ReadonlySet<string>,
  uploading: boolean,
): T | null {
  if (uploading) return null
  const due = rows.filter((r) => r.state === 'waiting' && r.nextTry <= now && !tripsWithWaitingChanges.has(r.tripId))
  due.sort((a, b) => a.createdAt - b.createdAt)
  return due[0] ?? null
}

/** The soonest time a waiting file becomes due on a timer, or null. */
export function nextFileWake(rows: readonly FileRuleRow[], now: number): number | null {
  let soonest: number | null = null
  for (const r of rows)
    if (r.state === 'waiting' && r.nextTry > now && (soonest === null || r.nextTry < soonest)) soonest = r.nextTry
  return soonest
}

/** What to do after a failed try (spec 0029, AC-5 to AC-8). */
export type FileOutcome =
  | { kind: 'done' }
  | { kind: 'retry'; nextTry: number }
  | { kind: 'failed'; message: string }
  | { kind: 'drop'; message: string }

export interface FileFailure {
  /** No answer at all: no signal, or storage unreachable. */
  network: boolean
  status?: number
  message?: string
}

const NO_SIGNAL = "Couldn't reach file storage. Check your connection."

/**
 * Reads a failed try. `tries` counts this failure. No signal and server errors
 * wait and retry, then stop after FILE_STUCK_TRIES. A file whose booking or trip
 * is gone is dropped. A file id the server already holds was uploaded before
 * and only its answer was lost, so it is done. Everything else is the file's own
 * problem and shows its reason.
 */
export function outcomeOf(f: FileFailure, tries: number, now: number): FileOutcome {
  if (!f.network) {
    if (f.status === 409 && f.message === FILE_ID_TAKEN) return { kind: 'done' }
    if (f.status === 404 && f.message === BOOKING_NOT_FOUND)
      return { kind: 'drop', message: 'The booking was deleted, so the file was not uploaded.' }
    if (f.status === 404 && f.message === TRIP_NOT_FOUND)
      return { kind: 'drop', message: "You're no longer in this trip, so the file was not uploaded." }
    if (f.status === 403 || f.status === 404)
      return { kind: 'drop', message: "You can't add files to this trip any more, so the file was not uploaded." }
    if (f.status !== undefined && f.status >= 400 && f.status < 500 && f.status !== 408 && f.status !== 429)
      return { kind: 'failed', message: f.message ?? "Couldn't upload" }
  }
  if (tries >= FILE_STUCK_TRIES) return { kind: 'failed', message: f.network ? NO_SIGNAL : (f.message ?? NO_SIGNAL) }
  return { kind: 'retry', nextTry: now + backoffMs(tries) }
}

/** "1 file waiting" / "3 files waiting". */
export function filesWaitingText(n: number): string {
  return n === 1 ? '1 file waiting' : `${n} files waiting`
}

/** The sign out warning, with changes and files together (spec 0029, AC-12). */
export function signOutBody(changes: number, files: number): string {
  const base =
    'Your trips stay in your account. Photos on this phone stay here too, and come back when you sign in again.'
  const lost: string[] = []
  if (changes > 0) lost.push(changes === 1 ? '1 change' : `${changes} changes`)
  if (files > 0) lost.push(files === 1 ? '1 file' : `${files} files`)
  if (lost.length === 0) return base
  const have = changes + files === 1 ? "hasn't" : "haven't"
  return `${lost.join(' and ')} ${have} reached the server yet and will be lost. ${base}`
}
