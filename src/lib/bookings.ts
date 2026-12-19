import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type { BookingView, CreateBookingInput, PatchBookingInput } from '../../shared/schema/index'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import { applyCreateBooking, applyUpdateBooking } from '@/lib/optimistic'
import { noRetryOnLostAccess } from '@/lib/trips'

/**
 * Bookings data and pure helpers for the Tickets tab (spec 0007). Query key
 * ['bookings', tripId], saved on the phone and refreshed by the sync
 * (spec 0011, AC-14). The Plan tab reads it too.
 * The pure helpers live in booking-rules.ts and are re-exported here.
 */

export * from '@/lib/booking-rules'

export const bookingsQuery = (tripId: string) =>
  queryOptions({
    queryKey: ['bookings', tripId],
    queryFn: async (): Promise<BookingView[]> =>
      (await api.trips[':id'].bookings.$get({ param: { id: tripId } })).json(),
    retry: noRetryOnLostAccess,
  })

/** 404 on a booking means a companion deleted it (AC-14). */
export const isBookingGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

const key = (tripId: string) => ['bookings', tripId] as const

function upsert(queryClient: QueryClient, tripId: string, booking: BookingView) {
  queryClient.setQueryData<BookingView[]>(key(tripId), (old) =>
    old ? [...old.filter((x) => x.id !== booking.id), booking] : [booking],
  )
}

const bookingTitle = (qc: QueryClient, tripId: string, bookingId: string) =>
  qc.getQueryData<BookingView[]>(key(tripId))?.find((x) => x.id === bookingId)?.title

const named = (title: string | undefined, what: string) => (title ? `${what} '${title}'` : `${what} a booking`)

/* Booking changes go through the offline queue (spec 0011). Files still need a connection. */

const CREATE = ['bookings', 'create'] as const
defineOffline<CreateBookingInput, BookingView>({
  key: CREATE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].bookings.$post({ param: { id: tripId }, json: input })).json() as Promise<BookingView>,
  apply: (qc, { tripId, ...input }) => applyCreateBooking(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, booking, { tripId }) => upsert(qc, tripId, booking),
  describe: (_qc, v) => `Add '${v.title}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface UpdateVars {
  bookingId: string
  patch: PatchBookingInput
}
const UPDATE = ['bookings', 'update'] as const
defineOffline<UpdateVars, BookingView>({
  key: UPDATE,
  run: async ({ tripId, bookingId, patch }) =>
    (
      await api.trips[':id'].bookings[':bookingId'].$patch({ param: { id: tripId, bookingId }, json: patch })
    ).json() as Promise<BookingView>,
  apply: (qc, { tripId, bookingId, patch }) => applyUpdateBooking(qc, tripId, bookingId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, booking, { tripId }) => upsert(qc, tripId, booking),
  describe: (qc, v) => named(bookingTitle(qc, v.tripId, v.bookingId), 'Edit'),
  recordId: (v) => v.bookingId,
  on404: 'drop',
})

interface DeleteVars {
  bookingId: string
}
const DELETE = ['bookings', 'delete'] as const
defineOffline<DeleteVars, void>({
  key: DELETE,
  run: async ({ tripId, bookingId }) => {
    try {
      await api.trips[':id'].bookings[':bookingId'].$delete({ param: { id: tripId, bookingId } })
    } catch (e) {
      if (!isBookingGone(e)) throw e
    }
  },
  apply: (qc, { tripId, bookingId }) =>
    qc.setQueryData<BookingView[]>(key(tripId), (old) => old?.filter((x) => x.id !== bookingId)),
  // Deleting a booking unlinks contacts (spec 0009, AC-12).
  touches: ({ tripId }) => [key(tripId), ['contacts', tripId]],
  describe: (qc, v) => named(bookingTitle(qc, v.tripId, v.bookingId), 'Delete'),
  recordId: (v) => v.bookingId,
  on404: 'done',
})

export const useCreateBooking = (tripId: string) => useOfflineChange<CreateBookingInput, BookingView>(CREATE, tripId)
export const useUpdateBooking = (tripId: string) => useOfflineChange<UpdateVars, BookingView>(UPDATE, tripId)

/** Removes the booking from the list at once (AC-10). Takes the booking id, as before. */
export function useDeleteBooking(tripId: string) {
  const change = useOfflineChange<DeleteVars, void>(DELETE, tripId)
  return {
    isPending: change.isPending,
    mutateAsync: (bookingId: string) => change.mutateAsync({ bookingId }),
    mutate: (bookingId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ bookingId }, opts),
  }
}
