import type { TripCard } from '../../shared/schema/trip-api.js'
import { daysBetween, formatShortDay, todayIst } from '../../shared/time.js'
import { groupTrips } from './trip-form.js'

/**
 * Pure ordering and wording rules for the opening screen, the trips carousel
 * and the grid (spec 0008). No React, so they are easy to test.
 */

/** Carousel order: oldest start on the left (AC-6). */
export function chronological(cards: readonly TripCard[]): TripCard[] {
  return [...cards].sort((a, b) => a.startDay.localeCompare(b.startDay) || a.name.localeCompare(b.name))
}

/** Which card the carousel opens on: the live trip, else the next upcoming, else the latest past (AC-6). */
export function focusIndex(sorted: readonly TripCard[]): number {
  if (sorted.length === 0) return 0
  const live = sorted.findIndex((c) => c.stage === 'live')
  if (live >= 0) return live
  const next = sorted.findIndex((c) => c.stage === 'planning')
  if (next >= 0) return next
  return sorted.length - 1
}

/** Grid order: live, then upcoming soonest first, then past latest first (AC-8). */
export function gridOrder(cards: readonly TripCard[]): TripCard[] {
  const g = groupTrips(cards)
  return [...g.now, ...g.upcoming, ...g.past]
}

/** The stage badge on a card: "Live", "Tomorrow", "In 10 days", "Ended 4 Mar" (AC-6). */
export function stageBadge(card: Pick<TripCard, 'stage' | 'startDay' | 'endDay'>, today: string = todayIst()): string {
  if (card.stage === 'live') return 'Live'
  if (card.stage === 'completed') return `Ended ${formatShortDay(card.endDay, today)}`
  const n = Math.max(0, daysBetween(today, card.startDay))
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  return `In ${n} days`
}

/** Your live trip, else your soonest upcoming one (AC-1, AC-2). */
export function nextTrip(cards: readonly TripCard[]): TripCard | null {
  const g = groupTrips(cards)
  return g.now[0] ?? g.upcoming[0] ?? null
}

/** The opening screen headline (AC-2). India time, like every date in the app. */
export function openingHeadline(cards: readonly TripCard[], today: string = todayIst()): string {
  const t = nextTrip(cards)
  if (!t) return 'Where to next?'
  if (t.stage === 'live') return `Day ${Math.max(1, daysBetween(t.startDay, today) + 1)} in ${t.name}`
  const n = daysBetween(today, t.startDay)
  if (n <= 0) return `${t.name} starts today`
  if (n === 1) return `${t.name} tomorrow`
  return `${t.name} in ${n} days`
}

export const OPENING_LIST_SIZE = 5

/** The opening screen's names: live, upcoming by start, then past latest first; at most 5 (AC-3). */
export function openingList(cards: readonly TripCard[]): { shown: TripCard[]; more: number } {
  const ordered = gridOrder(cards)
  return { shown: ordered.slice(0, OPENING_LIST_SIZE), more: Math.max(0, ordered.length - OPENING_LIST_SIZE) }
}

/** The wheel's Recent row: distinct destinations, newest trip first, at most 8 (AC-15). */
export function recentPlaces(cards: readonly TripCard[], max = 8): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const card of [...cards].sort((a, b) => b.startDay.localeCompare(a.startDay))) {
    for (const place of card.destinations) {
      const key = place.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push(place)
      if (out.length >= max) return out
    }
  }
  return out
}
