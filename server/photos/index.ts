import { env } from '../env.js'
import { unsplashSource, type PhotoSource } from './unsplash.js'

/**
 * Which photo source routes use (spec 0008). Read lazily: with no
 * UNSPLASH_ACCESS_KEY there is no source, and every cover stays a gradient.
 * Check scripts swap in a fake with setPhotoSource.
 */
let override: PhotoSource | null | undefined
let real: PhotoSource | null | undefined

export function getPhotoSource(): PhotoSource | null {
  if (override !== undefined) return override
  if (real === undefined) real = env.UNSPLASH_ACCESS_KEY ? unsplashSource(env.UNSPLASH_ACCESS_KEY) : null
  return real
}

/** For checks and tests: a fake source, null for "not configured", or undefined to go back to the real one. */
export function setPhotoSource(source: PhotoSource | null | undefined): void {
  override = source
}

export { PhotoSourceError, type PhotoSource } from './unsplash.js'
