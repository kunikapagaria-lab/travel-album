import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import type { PublicShare, PutShareInput, ShareView } from '../../shared/schema/shared-itinerary'
import { api } from '@/lib/api'

/**
 * The shared itinerary on the app side (spec 0024). Owner routes need a signal,
 * so none of these are queued for later: offline, the Share page turns its buttons off.
 */

export const shareQuery = (tripId: string) =>
  queryOptions({
    queryKey: ['trip', tripId, 'share'],
    queryFn: async (): Promise<ShareView> => (await api.trips[':id'].share.$get({ param: { id: tripId } })).json(),
    // Always ask the server: the page must match what visitors would see now.
    staleTime: 0,
    retry: false,
  })

/** A visitor's read of one live address. A 404 is the answer for any address that is not shared. */
export const publicShareQuery = (slug: string) =>
  queryOptions({
    queryKey: ['public-itinerary', slug],
    queryFn: async (): Promise<PublicShare> => (await api.public.itinerary[':slug'].$get({ param: { slug } })).json(),
    retry: false,
    staleTime: 30_000,
  })

function useShareMutation<V = void>(tripId: string, mutationKey: string, run: (vars: V) => Promise<ShareView>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', tripId, 'share', mutationKey],
    mutationFn: run,
    onSuccess: (view) => queryClient.setQueryData(shareQuery(tripId).queryKey, view),
  })
}

export function useSaveShare(tripId: string) {
  return useShareMutation(tripId, 'save', async (json: PutShareInput) =>
    (await api.trips[':id'].share.$put({ param: { id: tripId }, json })).json(),
  )
}

/** Publish, or Update when it is already published. */
export function usePublishShare(tripId: string) {
  return useShareMutation(tripId, 'publish', async () =>
    (await api.trips[':id'].share.publish.$post({ param: { id: tripId } })).json(),
  )
}

export function useUnpublishShare(tripId: string) {
  return useShareMutation(tripId, 'unpublish', async () =>
    (await api.trips[':id'].share.publish.$delete({ param: { id: tripId } })).json(),
  )
}
