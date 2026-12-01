/**
 * File storage for ticket files (spec 0007). Routes reach it only through
 * `storage()` in ./index.ts, so checks and tests can swap in the in memory fake.
 * Every method names exactly one key or one trip prefix; links last 5 minutes.
 */
export interface FileStorage {
  /** A signed PUT for one key, with its content type signed in. */
  createUploadUrl(key: string, contentType: string, size: number): Promise<string>
  /** A signed GET that opens inline in the browser under the given file name. */
  createDownloadUrl(key: string, fileName: string, contentType: string): Promise<string>
  /** What is stored under a key, or null when nothing is. */
  headObject(key: string): Promise<{ size: number; contentType: string | null } | null>
  deleteObjects(keys: readonly string[]): Promise<void>
  /** Deletes every object under a prefix. Safe to repeat. */
  deletePrefix(prefix: string): Promise<void>
}

/** How long every signed link stays valid (spec 0001). */
export const LINK_SECONDS = 5 * 60
