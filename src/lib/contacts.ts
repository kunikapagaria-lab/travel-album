import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type { ContactView, CreateContactInput, PatchContactInput } from '../../shared/schema/index'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import { applyCreateContact, applyUpdateContact } from '@/lib/optimistic'
import { requestSync } from '@/lib/sync'
import { noRetryOnLostAccess } from '@/lib/trips'

export * from '@/lib/contact-rules'

/**
 * Trip contacts in the app (spec 0009). Query key ['contacts', tripId]: one
 * list feeds Tickets & contacts, Plan days and booking details.
 */

export const contactsQuery = (tripId: string) =>
  queryOptions({
    queryKey: ['contacts', tripId],
    queryFn: async (): Promise<ContactView[]> =>
      (await api.trips[':id'].contacts.$get({ param: { id: tripId } })).json(),
    retry: noRetryOnLostAccess,
  })

/** 404 on a contact means a companion deleted it (AC-8). */
export const isContactGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

const key = (tripId: string) => ['contacts', tripId] as const

function upsert(queryClient: QueryClient, tripId: string, contact: ContactView) {
  queryClient.setQueryData<ContactView[]>(key(tripId), (old) =>
    old ? [...old.filter((x) => x.id !== contact.id), contact] : [contact],
  )
}

/**
 * Contacts changed on the server, e.g. a booking or item delete cleared some
 * links (AC-12). The delete bumped the trip revision, so the sync brings them.
 */
export function reloadContacts(_queryClient: QueryClient, _tripId: string) {
  requestSync()
}

const contactName = (qc: QueryClient, tripId: string, contactId: string) =>
  qc.getQueryData<ContactView[]>(key(tripId))?.find((x) => x.id === contactId)?.name

const named = (name: string | undefined, what: string) => (name ? `${what} '${name}'` : `${what} a contact`)

/* Contact changes go through the offline queue (spec 0011). */

const CREATE = ['contacts', 'create'] as const
defineOffline<CreateContactInput, ContactView>({
  key: CREATE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].contacts.$post({ param: { id: tripId }, json: input })).json() as Promise<ContactView>,
  apply: (qc, { tripId, ...input }) => applyCreateContact(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, contact, { tripId }) => upsert(qc, tripId, contact),
  describe: (_qc, v) => `Add '${v.name}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface UpdateVars {
  contactId: string
  patch: PatchContactInput
}
const UPDATE = ['contacts', 'update'] as const
defineOffline<UpdateVars, ContactView>({
  key: UPDATE,
  run: async ({ tripId, contactId, patch }) =>
    (
      await api.trips[':id'].contacts[':contactId'].$patch({ param: { id: tripId, contactId }, json: patch })
    ).json() as Promise<ContactView>,
  apply: (qc, { tripId, contactId, patch }) => applyUpdateContact(qc, tripId, contactId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, contact, { tripId }) => upsert(qc, tripId, contact),
  describe: (qc, v) => named(contactName(qc, v.tripId, v.contactId), 'Edit'),
  recordId: (v) => v.contactId,
  on404: 'drop',
})

interface DeleteVars {
  contactId: string
}
const DELETE = ['contacts', 'delete'] as const
defineOffline<DeleteVars, void>({
  key: DELETE,
  run: async ({ tripId, contactId }) => {
    try {
      await api.trips[':id'].contacts[':contactId'].$delete({ param: { id: tripId, contactId } })
    } catch (e) {
      if (!isContactGone(e)) throw e
    }
  },
  apply: (qc, { tripId, contactId }) =>
    qc.setQueryData<ContactView[]>(key(tripId), (old) => old?.filter((x) => x.id !== contactId)),
  touches: ({ tripId }) => [key(tripId)],
  describe: (qc, v) => named(contactName(qc, v.tripId, v.contactId), 'Delete'),
  recordId: (v) => v.contactId,
  on404: 'done',
})

export const useCreateContact = (tripId: string) => useOfflineChange<CreateContactInput, ContactView>(CREATE, tripId)
export const useUpdateContact = (tripId: string) => useOfflineChange<UpdateVars, ContactView>(UPDATE, tripId)

/** Removes it from the list at once (AC-11). Takes the contact id, as before. */
export function useDeleteContact(tripId: string) {
  const change = useOfflineChange<DeleteVars, void>(DELETE, tripId)
  return {
    isPending: change.isPending,
    mutateAsync: (contactId: string) => change.mutateAsync({ contactId }),
    mutate: (contactId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ contactId }, opts),
  }
}

/** Undo after a delete: create it again with the same id and fields (AC-11). */
export function undoInput(c: ContactView): CreateContactInput {
  const link = c.link && c.link.kind !== 'item' ? c.link : null
  return { id: c.id, name: c.name, role: c.role, phone: c.phone, hasWhatsApp: c.hasWhatsApp, notes: c.notes, link }
}

/** The browser's Contact Picker (Chrome on Android), when present (AC-7). */
export function hasContactPicker(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof window !== 'undefined' &&
    'ContactsManager' in window
  )
}

interface PickedContact {
  name?: string[]
  tel?: string[]
}

/** Lets the person choose one contact from their phone; returns its first name and number, or null if they cancel. */
export async function pickPhoneContact(): Promise<{ name: string; tel: string } | null> {
  const picker = (
    navigator as Navigator & {
      contacts?: { select: (props: string[], opts: { multiple: boolean }) => Promise<PickedContact[]> }
    }
  ).contacts
  if (!picker) return null
  try {
    const [picked] = await picker.select(['name', 'tel'], { multiple: false })
    if (!picked) return null
    return { name: picked.name?.[0]?.trim() ?? '', tel: picked.tel?.[0]?.trim() ?? '' }
  } catch {
    return null
  }
}
