import { useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { api } from '@/lib/api'
import { useOnline } from '@/lib/hooks'
import { placePhotosQuery } from '@/lib/place-photos'
import type { TripCard } from '../../shared/schema/trip-api'

/** Trips already tried this visit, so a failure is not repeated on every render. */
const tried = new Set<string>()

/**
 * Gives older trips that have no cover photo a place photo of their first
 * destination, once, when you are online. Trips made before this had only a
 * gradient. The server checks the pick and builds the cover; nothing happens
 * without an Unsplash key or when no photo is found, and the gradient stays.
 */
export function useDefaultCovers(cards: readonly TripCard[] | undefined) {
  const queryClient = useQueryClient()
  const online = useOnline()
  React.useEffect(() => {
    if (!online || !cards) return
    let live = true
    const missing = cards.filter((c) => !c.coverPhoto && c.destinations.length > 0 && !tried.has(c.id)).slice(0, 4)
    for (const card of missing) {
      tried.add(card.id)
      void (async () => {
        for (const place of card.destinations) {
          const found = await queryClient.fetchQuery(placePhotosQuery(place)).catch(() => null)
          const top = found?.photos[0]
          if (!top) continue
          const res = await api.trips[':id']
            .$patch({ param: { id: card.id }, json: { coverPhoto: { place, photoId: top.photoId } } })
            .catch(() => null)
          if (res?.ok && live) {
            void queryClient.invalidateQueries({ queryKey: ['trips'] })
            void queryClient.invalidateQueries({ queryKey: ['trip', card.id] })
            return
          }
        }
      })()
    }
    return () => {
      live = false
    }
  }, [cards, online, queryClient])
}
