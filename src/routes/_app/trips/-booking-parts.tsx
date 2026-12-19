import { useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { AttachedPhotos } from '@/components/album-parts'
import { BookingDetailsSheet } from '@/components/booking-details-sheet'
import { BookingSheet } from '@/components/booking-sheet'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from '@/components/ui/sonner'
import {
  changedBookingFormFields,
  createBody,
  emptyBookingForm,
  formFromBooking,
  useCreateBooking,
  useDeleteBooking,
  useUpdateBooking,
  type BookingFormValues,
} from '@/lib/bookings'
import { forgetUploads, uploadAll, type PickedFile } from '@/lib/booking-files'
import { reloadContacts } from '@/lib/contacts'
import { useOnline } from '@/lib/hooks'
import { errorText } from '@/lib/trips'
import type { BookingType } from '../../../../shared/schema/booking'
import type { BookingView } from '../../../../shared/schema/booking-api'
import type { TripView } from '../../../../shared/schema/trip-api'
import { todayIst } from '../../../../shared/time'

type FormState = { mode: 'create'; id: string } | { mode: 'edit'; booking: BookingView; initial: BookingFormValues }

/**
 * The booking sheets for a trip tab (spec 0007): details, add, edit, delete
 * confirm and the edit clash. Tickets and Plan both open them. Returns the
 * openers and the element to render once.
 */
export function useBookingFlows(
  trip: TripView,
  bookings: readonly BookingView[] | undefined,
  options: {
    /** Extra content in a booking's details sheet; `close` shuts the sheet first (spec 0009, AC-9). */
    detailsExtra?: (booking: BookingView, close: () => void) => React.ReactNode
  } = {},
) {
  const online = useOnline()
  const queryClient = useQueryClient()
  const create = useCreateBooking(trip.id)
  const update = useUpdateBooking(trip.id)
  const del = useDeleteBooking(trip.id)

  const [detailsId, setDetailsId] = React.useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = React.useState(false)
  const [form, setForm] = React.useState<FormState | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [confirm, setConfirm] = React.useState<BookingView | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)

  // Always show the latest copy; a booking a companion deleted closes its sheet.
  const shown = bookings?.find((b) => b.id === detailsId) ?? null

  const memberIds = trip.members.map((m) => m.userId)
  const today = todayIst()
  const defaultDay = today >= trip.startDay && today <= trip.endDay ? today : trip.startDay
  const newForm = (type: BookingType) => emptyBookingForm(type, defaultDay, memberIds)

  const openCreate = () => {
    setUploadingTo(null)
    setForm({ mode: 'create', id: uuidv7() })
    setFormOpen(true)
  }
  const openDetails = (b: BookingView) => {
    setDetailsId(b.id)
    setDetailsOpen(true)
  }
  const openEdit = (b: BookingView) => {
    setDetailsOpen(false)
    setUploadingTo(null)
    setForm({ mode: 'edit', booking: b, initial: formFromBooking(b) })
    setFormOpen(true)
  }
  const askDelete = (b: BookingView) => {
    setConfirm(b)
    setConfirmOpen(true)
  }

  /** The booking whose picked files are uploading, so the form can show their progress. */
  const [uploadingTo, setUploadingTo] = React.useState<string | null>(null)

  /** After the booking is saved: its files one by one; failures stay on its details with Retry (AC-8). */
  const uploadPicked = async (bookingId: string, files: PickedFile[]) => {
    if (files.length === 0) return
    setUploadingTo(bookingId)
    const { failed } = await uploadAll(queryClient, trip.id, bookingId, files)
    if (failed > 0) {
      toast(`${failed === 1 ? "1 file couldn't" : `${failed} files couldn't`} upload. Open the booking to retry.`)
    }
  }

  const save = async (values: BookingFormValues, files: PickedFile[]) => {
    if (!form) return
    if (form.mode === 'create') {
      await create.mutateAsync(createBody(form.id, values))
      await uploadPicked(form.id, files)
      return
    }
    const patch = changedBookingFormFields(form.initial, values)
    if (Object.keys(patch).length > 0) await update.mutateAsync({ bookingId: form.booking.id, patch })
    await uploadPicked(form.booking.id, files)
  }

  const saveAsNew = async (values: BookingFormValues, files: PickedFile[]) => {
    const id = uuidv7()
    await create.mutateAsync(createBody(id, values))
    toast('Saved as a new booking')
    await uploadPicked(id, files)
  }

  /** A PDF with several tickets: one booking each, each with the PDF attached. Stops at the first that fails. */
  const addMany = async (list: BookingFormValues[], file: PickedFile) => {
    let added = 0
    try {
      for (const values of list) {
        const id = uuidv7()
        await create.mutateAsync(createBody(id, values))
        added++
        await uploadPicked(id, [{ id: uuidv7(), file: file.file }])
      }
    } finally {
      if (added > 0) toast(`Added ${added} ${added === 1 ? 'booking' : 'bookings'}`)
    }
  }

  const deleteBooking = (b: BookingView) => {
    setDetailsOpen(false)
    del.mutate(b.id, {
      onSuccess: () => {
        forgetUploads(b.id)
        toast(`${b.title} deleted`)
        // Contacts linked to it are now unlinked (spec 0009, AC-12).
        reloadContacts(queryClient, trip.id)
      },
      onError: (e) => toast(errorText(e)),
    })
  }

  const fileCount = confirm?.attachments.length ?? 0
  const element = (
    <>
      {shown && (
        <BookingDetailsSheet
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          booking={shown}
          members={trip.members}
          currency={trip.currency}
          tripEndDay={trip.endDay}
          online={online}
          onEdit={() => openEdit(shown)}
          onDelete={() => askDelete(shown)}
          extra={options.detailsExtra?.(shown, () => setDetailsOpen(false))}
          photos={
            <AttachedPhotos
              trip={trip}
              link={{ bookingId: shown.id }}
              day={shown.startDay}
              onNavigate={() => setDetailsOpen(false)}
            />
          }
        />
      )}
      {form && (
        <BookingSheet
          open={formOpen}
          onOpenChange={setFormOpen}
          mode={form.mode}
          initial={form.mode === 'edit' ? form.initial : null}
          newForm={newForm}
          members={trip.members}
          currency={trip.currency}
          online={online}
          bookingId={uploadingTo}
          onSave={save}
          onSaveAsNew={saveAsNew}
          onAddMany={addMany}
        />
      )}
      {confirm && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={
            fileCount > 0
              ? `Delete ${confirm.title} and its ${fileCount} ${fileCount === 1 ? 'file' : 'files'}?`
              : `Delete ${confirm.title}?`
          }
          body="It goes for everyone in the trip. This can't be undone."
          confirmLabel="Delete"
          destructive
          onConfirm={() => deleteBooking(confirm)}
        />
      )}
    </>
  )

  return { openCreate, openDetails, element }
}
