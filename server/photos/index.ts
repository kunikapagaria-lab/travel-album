import { env } from '../env.js'
import { unsplashSource, type PhotoSource } from './unsplash.js'
import { wikimediaSource } from './wikimedia.js'

/**
 * Which photo source routes use (spec 0008). Read lazily: Unsplash when
 * UNSPLASH_ACCESS_KEY is set, otherwise Wikimedia Commons, which needs no key.
 * Check scripts swap in a fake with setPhotoSource.
 */
let override: PhotoSource | null | undefined
let real: PhotoSource | null | undefined

export function getPhotoSource(): PhotoSource | null {
  if (override !== undefined) return override
  if (real === undefined) real = env.UNSPLASH_ACCESS_KEY ? unsplashSource(env.UNSPLASH_ACCESS_KEY) : wikimediaSource()
  return real
}

/** For checks and tests: a fake source, null for "not configured", or undefined to go back to the real one. */
export function setPhotoSource(source: PhotoSource | null | undefined): void {
  override = source
}

export { PhotoSourceError, type PhotoSource } from './unsplash.js'
