import { stageBadge } from '@/lib/trip-home'
import type { TripCard } from '../../../shared/schema/trip-api'
import { formatDayRange, todayIst } from '../../../shared/time'

/**
 * The two small lines under a trip's name, without saying anything twice: a
 * place that is the trip's name is left out, and an ended trip gives only its
 * travellers, since its dates already show when it ended.
 */
export type TripLines = Pick<TripCard, 'name' | 'destinations' | 'startDay' | 'endDay' | 'stage' | 'memberCount'>

export function deckLines(card: TripLines, today: string = todayIst()): [string, string] {
  const name = card.name.trim().toLowerCase()
  const places = card.destinations.map((d) => d.split(',')[0]!.trim()).filter((p) => p.toLowerCase() !== name)
  const travellers = `${card.memberCount} ${card.memberCount === 1 ? 'traveller' : 'travellers'}`
  return [
    [formatDayRange(card.startDay, card.endDay, today), ...places].join(' · '),
    card.stage === 'completed' ? travellers : `${stageBadge(card, today)} · ${travellers}`,
  ]
}
