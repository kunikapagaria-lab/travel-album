import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/components/ui/sonner'
import { api, ApiRequestError } from '@/lib/api'
import { requestSync } from '@/lib/sync'
import { errorText } from '@/lib/trips'
import type { BookingView } from '../../shared/schema/booking-api'

/** Ticket file helpers (spec 0007). Files waiting to upload live in `file-outbox.ts` (spec 0029). */

export const STORAGE_NOT_SET_UP = "File storage isn't set up yet"

/** Error text for file actions: storage not set up shows its own words (AC-15). */
export function fileErrorText(e: unknown): string {
  if (e instanceof ApiRequestError && e.message === STORAGE_NOT_SET_UP) return STORAGE_NOT_SET_UP
  return errorText(e)
}

/** Deletes a file for everyone; it leaves the booking at once (AC-9). Already gone counts as done. */
export function useDeleteAttachment(tripId: string) {
  const queryClient = useQueryClient()
  const key = ['bookings', tripId]
  return useMutation({
    mutationKey: ['bookings', tripId, 'delete-file'],
    mutationFn: async (attachmentId: string) => {
      try {
        await api.trips[':id'].attachments[':attachmentId'].$delete({ param: { id: tripId, attachmentId } })
      } catch (e) {
        if (!(e instanceof ApiRequestError && e.status === 404)) throw e
      }
    },
    onMutate: async (attachmentId) => {
      await queryClient.cancelQueries({ queryKey: key })
      const before = queryClient.getQueryData<BookingView[]>(key)
      queryClient.setQueryData<BookingView[]>(key, (old) =>
        old?.map((b) => ({ ...b, attachments: b.attachments.filter((a) => a.id !== attachmentId) })),
      )
      return { before }
    },
    onError: (e, _id, ctx) => {
      if (ctx?.before) queryClient.setQueryData(key, ctx.before)
      toast(fileErrorText(e))
    },
    onSettled: () => requestSync(),
  })
}
