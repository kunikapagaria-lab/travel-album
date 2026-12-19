import { photoRef, type PhotoRef } from '../../shared/schema/photo.js'
import { PhotoSourceError, searchQuery, type PhotoSource } from './unsplash.js'

/**
 * Place photos from Wikimedia Commons: free, no key, no sign up. Used when
 * there is no Unsplash key. Only the server talks to the API, like Unsplash.
 * Photos are free licensed, and each cover keeps its author and file page for
 * the credit line.
 */

const API = 'https://commons.wikimedia.org/w/api.php'
const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php'
const TIMEOUT_MS = 6_000
/** One of the widths Wikimedia serves thumbnails in. */
const WIDTH = 1920
/** Wikimedia asks automated clients to name themselves. No personal details. */
const USER_AGENT = 'TripAlbum/1.0 (travel planning app)'
/** Not photos of the place itself. */
const NOT_A_VIEW = /map|flag|locator|logo|coat[ _]of[ _]arms|seal|diagram|chart|plan|stamp|emblem/i

/** Names that suggest a travel view, and names that suggest something duller. */
const SCENIC =
  /landscape|panorama|view|hill|mountain|beach|coast|backwater|lake|river|valley|waterfall|sunset|sunrise|skyline|temple|palace|fort|mosque|church|bridge|garden|forest|desert|island|village|boat/i
const DULL =
  /stadium|terminal|station|airport|museum|portrait|ceramic|league|office|building site|container|factory|election|protest|army|minister|president/i

/** Higher is a better cover. Equal scores keep the article's order. */
export const scenicScore = (title: string) => (SCENIC.test(title) ? 1 : 0) - (DULL.test(title) ? 2 : 0)

interface CommonsPage {
  pageid: number
  title: string
  index?: number
  imageinfo?: {
    thumburl?: string
    thumbwidth?: number
    thumbheight?: number
    width: number
    height: number
    mime: string
    descriptionurl: string
    extmetadata?: Record<string, { value?: unknown }>
  }[]
}

const plain = (html: unknown) =>
  typeof html === 'string'
    ? html
        .replace(/<[^>]*>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
    : ''

/** Turns a Commons file into our shape. Null unless it is a wide JPEG photograph that validates. */
export function toCommonsRef(page: CommonsPage, placeName: string): PhotoRef | null {
  const info = page.imageinfo?.[0]
  if (!info?.thumburl || info.mime !== 'image/jpeg' || NOT_A_VIEW.test(page.title)) return null
  if (info.width < 1000 || info.width < info.height) return null
  const author = plain(info.extmetadata?.Artist?.value).slice(0, 120)
  const parsed = photoRef.safeParse({
    provider: 'wikimedia',
    photoId: String(page.pageid),
    baseUrl: info.thumburl,
    color: '#3a3f4a',
    width: info.thumbwidth ?? info.width,
    height: info.thumbheight ?? info.height,
    alt: page.title
      .replace(/^File:/, '')
      .replace(/\.[a-z]+$/i, '')
      .slice(0, 300),
    place: placeName,
    credit: { name: author || 'Wikimedia Commons', profileUrl: info.descriptionurl, photoUrl: info.descriptionurl },
    downloadLocation: info.descriptionurl,
  })
  return parsed.success ? parsed.data : null
}

async function call(url: string, params: Record<string, string>): Promise<{ query?: { pages?: unknown[] } }> {
  const search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })
  let res: Response
  try {
    res = await fetch(`${url}?${search}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    throw new PhotoSourceError(`Wikimedia unreachable: ${String(e)}`)
  }
  // 429 (too many requests) lands here too: the caller falls back to what it has cached, or the gradient.
  if (!res.ok) throw new PhotoSourceError(`Wikimedia answered ${res.status}`)
  const body = (await res.json()) as { query?: { pages?: unknown[] }; error?: { info?: string } }
  if (body.error) throw new PhotoSourceError(`Wikimedia error: ${body.error.info ?? 'unknown'}`)
  return body
}

/** File details (size, thumbnail, author) from Commons, for one `titles` or `pageids` lookup. */
async function files(which: Record<string, string>): Promise<CommonsPage[]> {
  const body = await call(API, {
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: String(WIDTH),
    iiextmetadatafilter: 'Artist',
    ...which,
  })
  return (body.query?.pages ?? []) as CommonsPage[]
}

/** The pictures of the place's Wikipedia article, its main picture first, as file titles. */
async function articleFiles(placeName: string): Promise<string[]> {
  const body = await call(WIKIPEDIA_API, {
    generator: 'search',
    gsrsearch: searchQuery(placeName),
    gsrlimit: '1',
    prop: 'pageimages|images',
    piprop: 'name',
    imlimit: '60',
  })
  const page = body.query?.pages?.[0] as { pageimage?: string; images?: { title: string }[] } | undefined
  if (!page) return []
  const lead = page.pageimage ? [`File:${page.pageimage.replace(/_/g, ' ')}`] : []
  const rest = (page.images ?? []).map((i) => i.title).filter((t) => /\.jpe?g$/i.test(t) && !NOT_A_VIEW.test(t))
  // Commons takes up to 50 titles at once.
  return [...new Set([...lead, ...rest])].slice(0, 40)
}

export function wikimediaSource(): PhotoSource {
  return {
    async searchPhotos(placeName) {
      const titles = await articleFiles(placeName)
      if (titles.length === 0) return []
      const pages = await files({ titles: titles.join('|') })
      const order = new Map(titles.map((t, i) => [t, i]))
      return pages
        .sort(
          (a, b) =>
            scenicScore(b.title) - scenicScore(a.title) || (order.get(a.title) ?? 99) - (order.get(b.title) ?? 99),
        )
        .map((p) => toCommonsRef(p, placeName))
        .filter((p): p is PhotoRef => p !== null)
        .slice(0, 10)
    },

    async getPhoto(photoId, placeName) {
      if (!/^\d+$/.test(photoId)) return null
      const [page] = await files({ pageids: photoId })
      return page ? toCommonsRef(page, placeName) : null
    },

    // Wikimedia asks for no ping when a photo is used.
    async trackDownload() {},
  }
}
