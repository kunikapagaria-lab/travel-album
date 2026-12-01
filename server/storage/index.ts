import { createR2Storage } from './r2.js'
import type { FileStorage } from './types.js'

export type { FileStorage } from './types.js'

let current: FileStorage | null = null

/**
 * The file storage every route uses. R2 is set up on first use; when its
 * variables are missing this throws "File storage isn't set up yet" (500),
 * and only file routes ever see it (spec 0007, AC-15).
 */
export function storage(): FileStorage {
  current ??= createR2Storage()
  return current
}

/** Swaps the storage, for checks and tests (pass null to go back to R2). */
export function useStorage(next: FileStorage | null): void {
  current = next
}

/**
 * Runs a storage clean up that must never fail the request: the records are
 * already gone, and a leftover object is a harmless orphan under the trip prefix.
 */
export async function bestEffort(what: string, fn: (s: FileStorage) => Promise<void>): Promise<void> {
  try {
    await fn(storage())
  } catch (e) {
    console.error(JSON.stringify({ level: 'warn', msg: 'storage cleanup failed', what, error: String(e) }))
  }
}
