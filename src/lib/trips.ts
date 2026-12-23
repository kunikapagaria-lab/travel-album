import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import type { CreateTripInput, PatchTripInput, SetStageInput, TripCard, TripView } from '../../shared/schema/trip-api'
import { tripStage } from '../../shared/time'
import type { NamedSpan } from '../../shared/trip-overlap'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, sendChange, useOfflineChange } from '@/lib/offline-queue'
import { applyCreateTrip, patchTripView } from '@/lib/optimistic'
import { removeTripFromPhone, requestSync } from '@/lib/sync'

/**
 * Trips data for the app (spec 0005). Query keys: ['trips'] (home list),
 * ['trip', id] (one trip), ['invite', token] (an invite preview). Every
 * mutation below updates or invalidates the keys it touches.
 */

/** Shown under actions that need a connection while offline (spec 0011, AC-8). */
export const OFFLINE_SAVE = 'Needs a connection.'

/** 403 and 404 mean you lost the trip; retrying will not help. */
export function isLostAccess(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError && (error.status === 403 || error.status === 404)
}

export const noRetryOnLostAccess = (failures: number, error: unknown) => !isLostAccess(error) && failures < 1

/** A message a person can act on, for toasts and form errors. */
export function errorText(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status >= 500) return 'Something went wrong on our side. Try again.'
    return error.message
  }
  return "Couldn't reach the server. Check your connection and try again."
}

export const tripsQuery = queryOptions({
  queryKey: ['trips'],
  queryFn: async (): Promise<TripCard[]> => (await api.trips.$get()).json(),
})

/**
 * Your other trips as name and dates, for the date pickers to warn about a
 * clash before saving (the server checks again). Works from the saved list, so
 * it also works offline.
 */
export function useOtherTrips(exceptId?: string): NamedSpan[] {
  const { data } = useQuery(tripsQuery)
  return useMemo(
    () =>
      (data ?? [])
        .filter((t) => t.id !== exceptId)
        .map((t) => ({ name: t.name, startDay: t.startDay, endDay: t.endDay })),
    [data, exceptId],
  )
}

export const tripQuery = (id: string) =>
  queryOptions({
    queryKey: ['trip', id],
    queryFn: async (): Promise<TripView> => (await api.trips[':id'].$get({ param: { id } })).json(),
    retry: noRetryOnLostAccess,
  })

export const inviteQuery = (token: string) =>
  queryOptions({
    queryKey: ['invite', token],
    queryFn: async () => (await api.invites[':token'].$get({ param: { token } })).json(),
    retry: noRetryOnLostAccess,
    staleTime: 0,
  })

/**
 * Drops a trip and everything saved for it from this device, e.g. after
 * leaving or deleting it (AC-13, spec 0011 AC-15).
 */
export function forgetTrip(queryClient: QueryClient, id: string) {
  void removeTripFromPhone(queryClient, id)
}

/** After a trip mutation: store the fresh view and update its card on home; the sync fills in the rest. */
export function storeView(queryClient: QueryClient, view: TripView) {
  queryClient.setQueryData(['trip', view.id], view)
  queryClient.setQueryData<TripCard[]>(['trips'], (old) =>
    old?.map((c) =>
      c.id === view.id
        ? {
            ...c,
            name: view.name,
            destinations: view.destinations,
            startDay: view.startDay,
            endDay: view.endDay,
            cover: view.cover,
            coverPhoto: view.coverPhoto,
            stage: view.stage,
          }
        : c,
    ),
  )
}

/** A mutation that hit 403 or 404 reloads the trip, so the lost access screen shows. */
export function onTripError(queryClient: QueryClient, id: string) {
  return (error: unknown) => {
    if (isLostAccess(error)) void queryClient.invalidateQueries({ queryKey: ['trip', id] })
  }
}

/* Creating a trip, editing its details and its stage go through the offline queue (spec 0011). */

const CREATE = ['trips', 'create'] as const
defineOffline<CreateTripInput, TripView>({
  key: CREATE,
  run: async ({ tripId: _t, ...input }) => (await api.trips.$post({ json: input })).json(),
  apply: (qc, { tripId: _t, ...input }) => applyCreateTrip(qc, input),
  touches: ({ tripId }) => [['trips'], ['trip', tripId]],
  saved: (qc, view) => storeView(qc, view),
  describe: (_qc, v) => `Create '${v.name}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface UpdateVars {
  patch: PatchTripInput
}
const UPDATE = ['trip', 'update'] as const
defineOffline<UpdateVars, TripView>({
  key: UPDATE,
  run: async ({ tripId, patch }) => (await api.trips[':id'].$patch({ param: { id: tripId }, json: patch })).json(),
  // Moving items for new dates, and filling in a picked place photo, happen on the server.
  apply: (qc, { tripId, patch }) =>
    patchTripView(qc, tripId, (t) => {
      const next = {
        ...t,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.destinations !== undefined ? { destinations: patch.destinations } : {}),
        ...(patch.cover !== undefined ? { cover: patch.cover } : {}),
        ...(patch.startDay !== undefined ? { startDay: patch.startDay } : {}),
        ...(patch.endDay !== undefined ? { endDay: patch.endDay } : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.coverPhoto === null ? { coverPhoto: null } : {}),
      }
      return { ...next, stage: tripStage(next) }
    }),
  touches: ({ tripId }) => [['trip', tripId], ['trips'], ['items', tripId]],
  saved: (qc, view) => storeView(qc, view),
  describe: (qc, v) => `Edit '${qc.getQueryData<TripView>(['trip', v.tripId])?.name ?? 'the trip'}'`,
  recordId: (v) => `trip:${v.tripId}`,
  on404: 'drop',
})

const STAGE = ['trip', 'stage'] as const
defineOffline<SetStageInput, TripView>({
  key: STAGE,
  run: async ({ tripId, stageOverride }) =>
    (await api.trips[':id'].stage.$put({ param: { id: tripId }, json: { stageOverride } })).json(),
  apply: (qc, { tripId, stageOverride }) =>
    patchTripView(qc, tripId, (t) => {
      const next = { ...t, stageOverride }
      return { ...next, stage: tripStage(next) }
    }),
  touches: ({ tripId }) => [['trip', tripId], ['trips']],
  saved: (qc, view) => storeView(qc, view),
  describe: (qc, v) => `Change the stage of '${qc.getQueryData<TripView>(['trip', v.tripId])?.name ?? 'the trip'}'`,
  recordId: (v) => `stage:${v.tripId}`,
  on404: 'drop',
})

/** Creates a trip; resolves with its view, or undefined when it waits for a signal (use the input's id). */
export function useCreateTrip() {
  const qc = useQueryClient()
  const [saving, setSaving] = useState(false)
  return {
    isPending: saving,
    mutateAsync: async (input: CreateTripInput): Promise<TripView | undefined> => {
      setSaving(true)
      try {
        return await sendChange<CreateTripInput, TripView>(qc, CREATE, input.id, input)
      } finally {
        setSaving(false)
      }
    },
  }
}

/** Edits trip details. Takes the patch, as before. */
export function useUpdateTrip(id: string) {
  const change = useOfflineChange<UpdateVars, TripView>(UPDATE, id)
  return { isPending: change.isPending, mutateAsync: (patch: PatchTripInput) => change.mutateAsync({ patch }) }
}

/** Start or end a trip by hand, or go back to its dates (spec 0010, AC-2). */
export const useSetStage = (id: string) => useOfflineChange<SetStageInput, TripView>(STAGE, id)

/* Everything below needs a connection (spec 0011, AC-8). */

export function useResetInvite(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', id, 'invite-reset'],
    mutationFn: async () => (await api.trips[':id'].invite.reset.$post({ param: { id } })).json(),
    onSuccess: ({ inviteToken }) => {
      queryClient.setQueryData<TripView>(['trip', id], (old) => old && { ...old, inviteToken })
    },
    onError: onTripError(queryClient, id),
  })
}

export function useRemoveMember(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', id, 'remove-member'],
    mutationFn: async (userId: string): Promise<TripView> =>
      (await api.trips[':id'].members[':userId'].$delete({ param: { id, userId } })).json(),
    onSuccess: (view) => storeView(queryClient, view),
    onError: onTripError(queryClient, id),
  })
}

export function useHandOver(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', id, 'hand-over'],
    mutationFn: async (userId: string): Promise<TripView> =>
      (await api.trips[':id'].owner.$post({ param: { id }, json: { userId } })).json(),
    onSuccess: (view) => storeView(queryClient, view),
    onError: onTripError(queryClient, id),
  })
}

/** Leave and delete: the caller navigates home first, then calls `forgetTrip`. */
export function useLeaveTrip(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', id, 'leave'],
    mutationFn: async () => {
      await api.trips[':id'].leave.$post({ param: { id } })
    },
    onError: onTripError(queryClient, id),
  })
}

export function useDeleteTrip(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['trip', id, 'delete'],
    mutationFn: async () => {
      await api.trips[':id'].$delete({ param: { id } })
    },
    onError: onTripError(queryClient, id),
  })
}

export function useJoinTrip(token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['invite', token, 'join'],
    mutationFn: async () => (await api.invites[':token'].join.$post({ param: { token } })).json(),
    onSuccess: () => {
      // The new trip arrives with the next sync (spec 0011, AC-14).
      requestSync()
      void queryClient.invalidateQueries({ queryKey: ['invite', token] })
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ['invite', token] }),
  })
}

/** The share link for a trip's invite token (AC-7). */
export function inviteLink(token: string): string {
  return `${window.location.origin}/join/${token}`
}
