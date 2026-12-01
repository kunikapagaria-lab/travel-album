import { queryOptions, useQueries, useQuery } from '@tanstack/react-query'
import type { CoverPhoto, PlacePhotosResponse } from '../../shared/schema/photo'
import { api } from '@/lib/api'
import { useOnline } from '@/lib/hooks'

/**
 * Place photos from the server's cached Unsplash search (spec 0008).
 * Query key ['place-photos', <place name>]. The server caches for 30 days, so
 * the app keeps answers for an hour and never retries a failure hard.
 */
export const placePhotosQuery = (place: string) =>
  queryOptions({
    queryKey: ['place-photos', place],
    queryFn: async (): Promise<PlacePhotosResponse> =>
      (await api['place-photos'].$get({ query: { place } })).json(),
    staleTime: 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  })

/** The top photo for one place, or null (AC-18). `enabled: false` while the wheel is still turning. */
export function useTopPlacePhoto(place: string | null): { photo: CoverPhoto | null; loading: boolean } {
  const q = useQuery({ ...placePhotosQuery(place ?? ''), enabled: !!place })
  return { photo: q.data?.photos[0] ?? null, loading: !!place && q.isPending }
}

export const STACK_SIZE = 8

export type StackStatus = 'loading' | 'ok' | 'offline' | 'empty' | 'unavailable'

/**
 * The destination step's photo stack (AC-20): up to 8 photos taken in turn
 * from each place, first place first, one cached search per place.
 */
export function usePhotoStack(places: readonly string[]): { photos: CoverPhoto[]; status: StackStatus } {
  const online = useOnline()
  const results = useQueries({ queries: places.map((p) => placePhotosQuery(p)) })
  const lists = results.map((r) => r.data?.photos ?? [])
  const photos: CoverPhoto[] = []
  const seen = new Set<string>()
  for (let round = 0; photos.length < STACK_SIZE && lists.some((l) => l.length > round); round++) {
    for (const list of lists) {
      const p = list[round]
      if (p && !seen.has(p.photoId)) {
        seen.add(p.photoId)
        photos.push(p)
        if (photos.length >= STACK_SIZE) break
      }
    }
  }
  let status: StackStatus = 'ok'
  if (photos.length === 0) {
    if (results.some((r) => r.isPending && r.fetchStatus !== 'idle')) status = 'loading'
    else if (!online || results.some((r) => r.isError)) status = 'offline'
    else if (results.length > 0 && results.every((r) => r.data?.status === 'unavailable')) status = 'unavailable'
    else status = 'empty'
  }
  return { photos, status }
}

/** What the stack says when it has nothing to show (AC-20). */
export const STACK_MESSAGES: Record<Exclude<StackStatus, 'ok' | 'loading'>, string> = {
  offline: 'Photos need a connection',
  empty: 'No photos found',
  unavailable: "Place photos aren't set up yet",
}
