import { photoRef, withUtm, type PhotoRef } from '../../shared/schema/photo.js'

/**
 * The Unsplash calls the app makes (spec 0008), behind an interface so route
 * checks run with a fake. Only the server talks to Unsplash: the key stays
 * here, and people's IPs never reach it.
 */
export interface PhotoSource {
  /** Up to 10 photos for a place name. Throws PhotoSourceError on any failure. */
  searchPhotos(placeName: string): Promise<PhotoRef[]>
  /** One photo by id, or null when Unsplash doesn't know it. Throws PhotoSourceError on failure. */
  getPhoto(photoId: string, placeName: string): Promise<PhotoRef | null>
  /** Tells Unsplash a photo was used. Never throws. */
  trackDownload(downloadLocation: string): Promise<void>
}

export class PhotoSourceError extends Error {}

const API = 'https://api.unsplash.com'
const TIMEOUT_MS = 6_000

/** The part of an Unsplash photo object we read. */
interface UnsplashPhoto {
  id: string
  width: number
  height: number
  color: string | null
  alt_description: string | null
  urls: { raw: string }
  links: { html: string; download_location: string }
  user: { name: string; links: { html: string } }
}

/** Turns an Unsplash photo into our shape. Returns null for anything that doesn't validate. */
export function toPhotoRef(p: UnsplashPhoto, placeName: string): PhotoRef | null {
  const parsed = photoRef.safeParse({
    provider: 'unsplash',
    photoId: p.id,
    baseUrl: p.urls?.raw,
    color: /^#[0-9a-fA-F]{6}$/.test(p.color ?? '') ? p.color : '#3a3f4a',
    width: p.width,
    height: p.height,
    alt: p.alt_description ? p.alt_description.slice(0, 300) : null,
    place: placeName,
    credit: {
      name: p.user?.name?.slice(0, 120),
      profileUrl: p.user?.links?.html ? withUtm(p.user.links.html) : undefined,
      photoUrl: p.links?.html ? withUtm(p.links.html) : undefined,
    },
    downloadLocation: p.links?.download_location,
  })
  return parsed.success ? parsed.data : null
}

/** "Kerala, India" searches as "Kerala India". */
export function searchQuery(placeName: string): string {
  return placeName.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
}

export function unsplashSource(accessKey: string): PhotoSource {
  async function call(url: string): Promise<Response> {
    let res: Response
    try {
      res = await fetch(url, {
        headers: { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (e) {
      throw new PhotoSourceError(`Unsplash unreachable: ${String(e)}`)
    }
    return res
  }

  return {
    async searchPhotos(placeName) {
      const params = new URLSearchParams({
        query: searchQuery(placeName),
        per_page: '10',
        content_filter: 'high',
      })
      const res = await call(`${API}/search/photos?${params}`)
      if (!res.ok) throw new PhotoSourceError(`Unsplash search answered ${res.status}`)
      const body = (await res.json()) as { results?: UnsplashPhoto[] }
      return (body.results ?? []).map((p) => toPhotoRef(p, placeName)).filter((p): p is PhotoRef => p !== null)
    },

    async getPhoto(photoId, placeName) {
      const res = await call(`${API}/photos/${encodeURIComponent(photoId)}`)
      if (res.status === 404) return null
      if (!res.ok) throw new PhotoSourceError(`Unsplash photo answered ${res.status}`)
      return toPhotoRef((await res.json()) as UnsplashPhoto, placeName)
    },

    async trackDownload(downloadLocation) {
      // Only ever call Unsplash's own API host with our key.
      if (!downloadLocation.startsWith(`${API}/`)) return
      try {
        await call(downloadLocation)
      } catch {
        // Tracking is best effort; a failed ping must never affect a save.
      }
    },
  }
}
