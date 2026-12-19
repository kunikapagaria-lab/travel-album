/**
 * The head of the shared page (spec 0024, AC-14, AC-15). Chat apps do not run the
 * app, so the server writes the trip name and cover into the page's head for them.
 * Pure: no database, no network. Every value is escaped before it goes in.
 */
import { photoUrl } from '../../shared/schema/photo.js'
import type { PublicShare } from '../../shared/schema/shared-itinerary.js'
import { formatDayRange } from '../../shared/time.js'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Safe inside element text and inside a quoted attribute. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!)
}

const NEUTRAL_TITLE = 'Trip Album'
const NEUTRAL_DESCRIPTION = 'Plan a trip with your group, use it on the road, keep the album.'

export interface PageHead {
  title: string
  description: string
  image: string | null
}

/** What the tags say. An address that is not shared gets the app's own words and no trip details (AC-14). */
export function headFor(share: PublicShare | null): PageHead {
  if (!share) return { title: NEUTRAL_TITLE, description: NEUTRAL_DESCRIPTION, image: null }
  const { trip } = share.snapshot
  const where = trip.destinations.length ? ` · ${trip.destinations.join(', ')}` : ''
  return {
    title: trip.name,
    description: `${formatDayRange(trip.startDay, trip.endDay)}${where}. A shared itinerary on Trip Album.`,
    image: trip.coverPhoto ? photoUrl(trip.coverPhoto.baseUrl, 1200, 1.91) : null,
  }
}

/** Puts the tags into the app's own index.html, and asks search engines not to list the page (AC-15). */
export function sharePageHtml(template: string, head: PageHead, pageUrl: string): string {
  const title = escapeHtml(head.title)
  const description = escapeHtml(head.description)
  const tags = [
    '<meta name="robots" content="noindex, nofollow" />',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Trip Album" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
    `<meta name="twitter:card" content="${head.image ? 'summary_large_image' : 'summary'}" />`,
    ...(head.image ? [`<meta property="og:image" content="${escapeHtml(head.image)}" />`] : []),
  ].join('\n    ')
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"\s*\/?>/,
      () => `<meta name="description" content="${description}" />`,
    )
    .replace('</head>', () => `    ${tags}\n  </head>`)
}
