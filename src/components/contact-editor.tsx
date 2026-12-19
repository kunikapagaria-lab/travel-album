import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { ContactSheet, type ContactFormValues } from '@/components/contact-sheet'
import { toast } from '@/components/ui/sonner'
import { bookingsQuery } from '@/lib/bookings'
import { undoInput, useCreateContact, useDeleteContact, useUpdateContact } from '@/lib/contacts'
import { useOnline } from '@/lib/hooks'
import { errorText } from '@/lib/trips'
import type { ContactLinkInput, ContactView, PatchContactInput } from '../../shared/schema/contact-api'
import type { TripView } from '../../shared/schema/trip-api'
import { dayRange } from '../../shared/time'

const UNDO_MS = 6000

type SheetState =
  | { mode: 'create'; id: string; initial: ContactFormValues }
  | { mode: 'edit'; contact: ContactView; initial: ContactFormValues }

/** A new contact starts as a driver with WhatsApp on (spec 0009, AC-5). */
const blank = (link: ContactLinkInput): ContactFormValues => ({
  name: '',
  role: 'driver',
  phone: '',
  hasWhatsApp: true,
  notes: '',
  link,
})

const formOf = (c: ContactView): ContactFormValues => ({
  name: c.name,
  role: c.role,
  phone: c.phone,
  hasWhatsApp: c.hasWhatsApp,
  notes: c.notes,
  link: c.link && c.link.kind !== 'item' ? c.link : null,
})

/** Only the fields that changed (AC-8), so two members editing different fields both keep theirs. */
function changedFields(before: ContactFormValues, after: ContactFormValues): PatchContactInput {
  const patch: PatchContactInput = {}
  if (after.name.trim() !== before.name.trim()) patch.name = after.name
  if (after.role !== before.role) patch.role = after.role
  if (after.phone.trim() !== before.phone) patch.phone = after.phone
  if (after.hasWhatsApp !== before.hasWhatsApp) patch.hasWhatsApp = after.hasWhatsApp
  if (after.notes !== before.notes) patch.notes = after.notes
  if (JSON.stringify(after.link) !== JSON.stringify(before.link)) patch.link = after.link
  return patch
}

/**
 * Adding and editing contacts from anywhere in a trip (spec 0009): Tickets &
 * contacts, a Plan day, a booking's details. Returns openers and the sheet to
 * render once. Delete has an Undo toast (AC-11).
 */
export function useContactEditor(trip: TripView) {
  const tripId = trip.id
  const online = useOnline()
  const bookings = useQuery(bookingsQuery(tripId))
  const create = useCreateContact(tripId)
  const update = useUpdateContact(tripId)
  const del = useDeleteContact(tripId)
  const [sheet, setSheet] = React.useState<SheetState | null>(null)
  const [open, setOpen] = React.useState(false)

  const openNew = React.useCallback((link: ContactLinkInput = null) => {
    setSheet({ mode: 'create', id: uuidv7(), initial: blank(link) })
    setOpen(true)
  }, [])
  const openEdit = React.useCallback((contact: ContactView) => {
    setSheet({ mode: 'edit', contact, initial: formOf(contact) })
    setOpen(true)
  }, [])

  const days = React.useMemo(() => dayRange(trip.startDay, trip.endDay), [trip.startDay, trip.endDay])
  const bookingChoices = React.useMemo(
    () =>
      [...(bookings.data ?? [])]
        .sort((a, b) => (a.startDay ?? '9999').localeCompare(b.startDay ?? '9999') || a.title.localeCompare(b.title))
        .map((b) => ({ id: b.id, title: b.title })),
    [bookings.data],
  )

  const save = async (values: ContactFormValues) => {
    if (!sheet) return
    if (sheet.mode === 'create') {
      await create.mutateAsync({ id: sheet.id, ...values })
      return
    }
    const patch = changedFields(sheet.initial, values)
    if (Object.keys(patch).length === 0) return
    await update.mutateAsync({ contactId: sheet.contact.id, patch })
  }

  const saveAsNew = async (values: ContactFormValues) => {
    await create.mutateAsync({ id: uuidv7(), ...values })
    toast('Saved as a new contact')
  }

  const remove = (contact: ContactView) => {
    setOpen(false)
    del.mutate(contact.id, {
      onSuccess: () =>
        toast('Contact deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => create.mutate(undoInput(contact), { onError: (e) => toast(errorText(e)) }),
          },
        }),
      onError: (e) => toast(errorText(e)),
    })
  }

  const element = sheet && (
    <ContactSheet
      open={open}
      onOpenChange={setOpen}
      mode={sheet.mode}
      initial={sheet.initial}
      days={days}
      bookings={bookingChoices}
      online={online}
      onSave={save}
      onSaveAsNew={saveAsNew}
      onDelete={sheet.mode === 'edit' ? () => remove(sheet.contact) : undefined}
    />
  )

  return { openNew, openEdit, element }
}
