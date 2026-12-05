import { z } from 'zod'
import { CAPS } from '../primitives.js'

/**
 * Place photo covers (spec 0008). The server always builds these from an
 * Unsplash response; the client only ever names a photo id. A cover photo is
 * public level data, like the gradient `cover` key: a stock place photo plus
 * its credit, safe on the invite preview and the shared itinerary.
 */

export const UNSPLASH_IMAGE_ORIGIN = 'https://images.unsplash.com/'
/** Wikimedia Commons images: the keyless source used when there is no Unsplash key. */
export const WIKIMEDIA_IMAGE_ORIGIN = 'https://upload.wikimedia.org/'

const httpsUrl = z.url({ protocol: /^https$/ }).max(2000)

export const photoCredit = z.object({
  name: z.string().trim().min(1).max(CAPS.name),
  profileUrl: httpsUrl,
  photoUrl: httpsUrl,
})

export const coverPhoto = z.object({
  provider: z.enum(['unsplash', 'wikimedia']),
  photoId: z.string().min(1).max(64),
  baseUrl: httpsUrl.refine(
    (u) => u.startsWith(UNSPLASH_IMAGE_ORIGIN) || u.startsWith(WIKIMEDIA_IMAGE_ORIGIN),
    'must be an Unsplash or Wikimedia image',
  ),
  /** Placeholder colour while the image loads. Lives in data, so the tokens rule holds for components. */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: z.string().max(300).nullable(),
  /** Which of the trip's destinations this photo came from. */
  place: z.string().trim().min(1).max(CAPS.name),
  credit: photoCredit,
})
export type CoverPhoto = z.infer<typeof coverPhoto>

/** A cached search result: a cover photo plus the link Unsplash asks us to call when a photo is used. */
export const photoRef = coverPhoto.extend({ downloadLocation: httpsUrl })
export type PhotoRef = z.infer<typeof photoRef>

/** What the client sends to pick a photo: the server fills in the rest. */
export const coverPhotoPick = z.object({
  place: z.string().trim().min(1).max(CAPS.name),
  photoId: z.string().min(1).max(64),
})
export type CoverPhotoPick = z.infer<typeof coverPhotoPick>

/** The cache key for a place name: "Kerala, India" and " kerala,  india " are one entry. */
export function placeKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
}

/** GET /api/place-photos answer. `unavailable` means no key, or Unsplash failing with nothing cached. */
export interface PlacePhotosResponse {
  status: 'ok' | 'unavailable'
  photos: CoverPhoto[]
}

/** Unsplash asks apps to add these to every link back to it. */
export const UNSPLASH_UTM = 'utm_source=trip_album&utm_medium=referral'

export function withUtm(url: string): string {
  return url + (url.includes('?') ? '&' : '?') + UNSPLASH_UTM
}

/** The Unsplash site link for the credit line. */
export const UNSPLASH_HOME = withUtm('https://unsplash.com/')

/**
 * A sized image URL from a photo's raw base. Width is the element width times
 * the device pixel ratio, capped at 2400 (AC-11). `aspect` crops to w:h.
 */
export function photoUrl(baseUrl: string, width: number, aspect?: number): string {
  // Wikimedia only serves set sizes, so its saved thumbnail is used as it is (the page crops it).
  if (baseUrl.startsWith(WIKIMEDIA_IMAGE_ORIGIN)) return baseUrl
  const w = Math.max(64, Math.min(2400, Math.ceil(width)))
  const params = new URLSearchParams({ w: String(w), fit: 'crop', crop: 'entropy', auto: 'format', q: '75' })
  if (aspect && Number.isFinite(aspect) && aspect > 0) params.set('h', String(Math.round(w / aspect)))
  return baseUrl + (baseUrl.includes('?') ? '&' : '?') + params.toString()
}
