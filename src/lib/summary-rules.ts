import { balances, suggestedPayments } from '../../shared/balances.js'
import type { SpendCategory } from '../../shared/schema/trip.js'
import { compareMoney } from '../../shared/money.js'
import { SPEND_CATEGORIES, SPEND_LABELS, spentByCategory } from '../../shared/spend.js'
import { dayRange, todayIst } from '../../shared/time.js'
import { comparePhotos } from './album-rules.js'

/**
 * The rules behind the completed trip summary (spec 0023). Plain functions, no
 * React and no network, so a test can check every number. Money always goes
 * through the same shared functions the Money tab uses.
 */

/** How many hearted photos the summary shows (AC-9). */
export const SUMMARY_PHOTOS = 6

/** Days from the start day to the end day, both counted (AC-5, AC-6). */
export function dayCount(startDay: string, endDay: string): number {
  return dayRange(startDay, endDay).length
}

/** "7 days", "1 day" (AC-5). */
export const daysText = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'}`

/** Different places: distinct place names across the items, ignoring capitals and extra spaces. An item with no place counts for nothing (AC-7). */
export function distinctPlaces(items: readonly { place: { name: string } | null }[]): number {
  const seen = new Set<string>()
  for (const i of items) {
    const name = i.place?.name.trim().replace(/\s+/g, ' ').toLowerCase()
    if (name) seen.add(name)
  }
  return seen.size
}

export interface Tile {
  key: 'days' | 'places' | 'bookings' | 'companions'
  label: string
  count: number
}

/** The "Trip in numbers" tiles. Days and companions always show; places and bookings are left out at 0 (AC-6). */
export function summaryTiles(n: { days: number; places: number; bookings: number; companions: number }): Tile[] {
  const tiles: Tile[] = [{ key: 'days', label: n.days === 1 ? 'Day' : 'Days', count: n.days }]
  if (n.places > 0) tiles.push({ key: 'places', label: n.places === 1 ? 'Place' : 'Places', count: n.places })
  if (n.bookings > 0)
    tiles.push({ key: 'bookings', label: n.bookings === 1 ? 'Booking' : 'Bookings', count: n.bookings })
  tiles.push({ key: 'companions', label: n.companions === 1 ? 'Companion' : 'Companions', count: n.companions })
  return tiles
}

export interface CategoryRow {
  category: SpendCategory
  label: string
  amount: string
}

/** Spending by category: only categories with spending, largest first, ties in the usual category order (AC-10). */
export function categoryRows(expenses: readonly { category: SpendCategory; amount: string }[]): CategoryRow[] {
  const spent = spentByCategory(expenses)
  return SPEND_CATEGORIES.filter((c) => compareMoney(spent[c], '0.00') > 0)
    .map((category) => ({ category, label: SPEND_LABELS[category], amount: spent[category] }))
    .sort((a, b) => compareMoney(b.amount, a.amount))
}

export interface PaymentLine {
  from: string
  to: string
  amount: string
}

/** Who pays whom to settle up, from the same rule as the Money tab (AC-10). Empty means all settled up. */
export function paymentLines(
  expenses: Parameters<typeof balances>[0],
  settlements: Parameters<typeof balances>[1],
): PaymentLine[] {
  return suggestedPayments(balances(expenses, settlements))
}

/** The name shown for a person on the money lines: a current companion, else a saved former one, else "Someone who left" (AC-16). */
export function personName(
  userId: string,
  members: readonly { userId: string; name: string }[],
  former: readonly { userId: string; name: string }[],
): string {
  return (
    members.find((m) => m.userId === userId)?.name ??
    former.find((f) => f.userId === userId)?.name ??
    'Someone who left'
  )
}

interface PickPhoto {
  id: string
  favorite: boolean
  sortKey: number
}

/**
 * Which photos the summary shows (AC-9): up to 6 hearted ones in the album's
 * order; else the album cover alone; else a link, depending on whether there
 * are any photos at all.
 */
export type PhotoPick<T extends PickPhoto> =
  | { kind: 'photos'; photos: T[] }
  | { kind: 'cover'; photos: [T] }
  | { kind: 'open-album' }
  | { kind: 'add-photos' }

export function pickPhotos<T extends PickPhoto>(photos: readonly T[], coverPhotoId: string | null): PhotoPick<T> {
  const hearted = photos.filter((p) => p.favorite).sort(comparePhotos)
  if (hearted.length > 0) return { kind: 'photos', photos: hearted.slice(0, SUMMARY_PHOTOS) }
  const cover = coverPhotoId ? photos.find((p) => p.id === coverPhotoId) : undefined
  if (cover) return { kind: 'cover', photos: [cover] }
  return photos.length > 0 ? { kind: 'open-album' } : { kind: 'add-photos' }
}

/** True when the trip was ended by hand before its dates were over (AC-4). */
export function endedEarly(
  trip: { endDay: string; stageOverride: string | null },
  today: string = todayIst(),
): boolean {
  return trip.stageOverride === 'completed' && today <= trip.endDay
}
