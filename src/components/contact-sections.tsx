import { Plus, UsersRound } from 'lucide-react'
import * as React from 'react'
import { ContactRow } from '@/components/contact-row'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { ListGroup } from '@/components/list-row'
import { SectionHeader } from '@/components/section-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CONTACT_ROLE_GROUPS, contactLinkText, groupContacts } from '@/lib/contact-rules'
import { errorText } from '@/lib/trips'
import type { ContactView } from '../../shared/schema/contact-api'

type ContactsQueryState = {
  data: ContactView[] | undefined
  isPending: boolean
  error: unknown
  isFetching: boolean
  refetch: () => unknown
}

/**
 * The Contacts section of Tickets & contacts (spec 0009, AC-1 to AC-4):
 * grouped by role, emergency first; each row with Call and WhatsApp.
 */
export function ContactsSection({
  contacts,
  tripStartDay,
  bookingTitle,
  online,
  onOpen,
  onAdd,
}: {
  contacts: ContactsQueryState
  tripStartDay: string
  bookingTitle: (id: string) => string | undefined
  online: boolean
  onOpen: (c: ContactView) => void
  onAdd: () => void
}) {
  const headingId = React.useId()
  const groups = React.useMemo(() => groupContacts(contacts.data ?? []), [contacts.data])

  let body: React.ReactNode
  if (contacts.isPending) {
    body = (
      <div role="status" aria-label="Loading contacts" className="flex flex-col gap-2 rounded-xl bg-card p-2 shadow-card">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
    )
  } else if (!contacts.data) {
    body = <ErrorState message={errorText(contacts.error)} onRetry={() => void contacts.refetch()} retrying={contacts.isFetching} />
  } else if (contacts.data.length === 0) {
    body = (
      <EmptyState
        as="h3"
        icon={UsersRound}
        title="No contacts yet"
        description="Drivers, hotels, guides and emergency numbers for the trip."
        action={
          <Button onClick={onAdd} disabled={!online}>
            <Plus aria-hidden />
            Add contact
          </Button>
        }
        className="rounded-xl bg-card py-10 shadow-card"
      />
    )
  } else {
    body = groups.map((g) => (
      <div key={g.role} className="flex flex-col gap-1">
        <h3 className="px-1 text-label text-muted-foreground">
          {CONTACT_ROLE_GROUPS[g.role]} · {g.contacts.length}
        </h3>
        <ListGroup>
          {g.contacts.map((c) => (
            <ContactRow key={c.id} contact={c} linkText={contactLinkText(c.link, tripStartDay, bookingTitle)} onOpen={() => onOpen(c)} />
          ))}
        </ListGroup>
      </div>
    ))
  }

  const hasContacts = (contacts.data?.length ?? 0) > 0
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <SectionHeader
        id={headingId}
        title={hasContacts ? `Contacts · ${contacts.data!.length}` : 'Contacts'}
        action={
          hasContacts ? (
            <Button variant="ghost" onClick={onAdd} disabled={!online}>
              <Plus aria-hidden />
              Add contact
            </Button>
          ) : undefined
        }
      />
      {body}
    </section>
  )
}

/** The contacts linked to one booking, in its details sheet (spec 0009, AC-9). */
export function BookingContacts({
  contacts,
  online,
  onOpen,
  onAdd,
}: {
  contacts: readonly ContactView[]
  online: boolean
  onOpen: (c: ContactView) => void
  onAdd: () => void
}) {
  const headingId = React.useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className="text-label text-muted-foreground">
          Contacts{contacts.length > 0 ? ` · ${contacts.length}` : ''}
        </h3>
        <Button variant="ghost" onClick={onAdd} disabled={!online}>
          <Plus aria-hidden />
          Add contact
        </Button>
      </div>
      {contacts.length > 0 && (
        <ListGroup>
          {contacts.map((c) => (
            <ContactRow key={c.id} contact={c} onOpen={() => onOpen(c)} />
          ))}
        </ListGroup>
      )}
    </section>
  )
}
