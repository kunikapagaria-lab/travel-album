import type { QueryClient } from '@tanstack/react-query'
import type { TripCard } from '../../shared/schema/trip-api.js'

/**
 * The rules of the phone's sync (spec 0011, AC-14 to AC-16). Pure, so tests
 * can check them without the app; sync.ts does the fetching and applying.
 */

/** Revision per trip, as last handed back by a sync. Saved with the cache. */
export type Revs = Record<string, number>

export const SYNC_REVS_KEY = ['syncRevs'] as const

/** What the phone tells the server it holds: every saved revision except trips with changes waiting (AC-16). */
export function haveFrom(revs: Revs, isWaiting: (tripId: string) => boolean): Revs {
  return Object.fromEntries(Object.entries(revs).filter(([id]) => !isWaiting(id)))
}

/**
 * The trips list after a sync (AC-16): the server's list, except that the
 * phone's card wins for trips that `keepLocal` (changes waiting), and such
 * cards the server does not know yet (a trip created offline) stay. Newest
 * start first, like the server.
 */
export function mergeTripCards(
  server: TripCard[],
  cached: TripCard[] | undefined,
  keepLocal: (tripId: string) => boolean,
): TripCard[] {
  const local = new Map((cached ?? []).filter((c) => keepLocal(c.id)).map((c) => [c.id, c]))
  const merged = server.map((c) => local.get(c.id) ?? c)
  const known = new Set(server.map((c) => c.id))
  for (const c of local.values()) if (!known.has(c.id)) merged.push(c)
  return merged.sort((a, b) => b.startDay.localeCompare(a.startDay))
}

/** Forget a trip's revision, so the next sync downloads it again (after a refused or dropped change, AC-11). */
export function markForRefresh(qc: QueryClient, tripId: string) {
  qc.setQueryData<Revs>(SYNC_REVS_KEY, (old) => {
    if (!old || !(tripId in old)) return old
    const { [tripId]: _drop, ...rest } = old
    return rest
  })
}
