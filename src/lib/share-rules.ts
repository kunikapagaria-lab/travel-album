import type { BookingType } from '../../shared/schema/booking.js'
import type { PublicEntry } from '../../shared/schema/shared-itinerary.js'
import { formatTimeIst } from '../../shared/time.js'

/** Plain words for a booking type on the shared page (spec 0024, AC-10). */
export const BOOKING_WORDS: Record<BookingType, string> = {
  flight: 'Flight',
  train: 'Train',
  bus: 'Bus',
  hotel: 'Stay',
  car_rental: 'Car rental',
  event: 'Event',
  other: 'Booking',
}

/** The public address of a shared itinerary, from the site's own address (spec 0024, AC-3). */
export function shareUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/$/, '')}/s/${slug}`
}

/** The title line of one entry: an item's title, or a booking's type with where from and to. */
export function entryTitle(entry: PublicEntry): string {
  if (entry.kind === 'item') return entry.title
  const word = BOOKING_WORDS[entry.type] ?? 'Booking'
  if (entry.fromName && entry.toName) return `${word}: ${entry.fromName} to ${entry.toName}`
  return entry.fromName || entry.toName ? `${word}: ${entry.fromName ?? entry.toName}` : word
}

/** The time of an entry in India time, or null when it has none (the page and the PDF both use this). */
export function entryTimeText(e: PublicEntry): string | null {
  if (!e.startAt) return null
  return e.endAt ? `${formatTimeIst(e.startAt)} to ${formatTimeIst(e.endAt)}` : formatTimeIst(e.startAt)
}
