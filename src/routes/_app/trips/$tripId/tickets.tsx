import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import * as React from 'react'
import { useContactEditor } from '@/components/contact-editor'
import { BookingContacts, ContactsSection } from '@/components/contact-sections'
import { ErrorState } from '@/components/empty-state'
import { ListGroup, ListRow } from '@/components/list-row'
import { SectionHeader } from '@/components/section-header'
import { TicketCard } from '@/components/ticket-card'
import { Button } from '@/components/ui/button'
import { ToggleChip } from '@/components/ui/chip'
import { Skeleton } from '@/components/ui/skeleton'
import {
  bookingsQuery,
  bookingVenue,
  bookingWhen,
  groupBookings,
  readOnlyMine,
  ticketFields,
  typeConfig,
  writeOnlyMine,
} from '@/lib/bookings'
import { contactsQuery } from '@/lib/contacts'
import { useNow, useOnline } from '@/lib/hooks'
import { bookingIcon } from '@/lib/icons'
import { errorText, isLostAccess } from '@/lib/trips'
import { cn } from '@/lib/utils'
import type { BookingView } from '../../../../../shared/schema/booking-api'
import { useBookingFlows } from '../-booking-parts'
import { useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/tickets')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(bookingsQuery(params.tripId))
    void context.queryClient.prefetchQuery(contactsQuery(params.tripId))
  },
  // A reminder opens a booking's details sheet (spec 0012, AC-6).
  validateSearch: (search: Record<string, unknown>): { booking?: string } =>
    typeof search.booking === 'string' && search.booking.length > 0 && search.booking.length <= 64
      ? { booking: search.booking }
      : {},
  component: TicketsTab,
})

/**
 * Tickets & contacts (spec 0007, spec 0009): the trip's wallet. The next
 * booking on top as a full ticket, then the rest in time order, bookings
 * outside the trip dates, the trip's contacts by role, and past bookings
 * folded away. Only mine narrows the bookings to your own.
 */
function TicketsTab() {
  const { tripId } = Route.useParams()
  const { booking: targetBooking } = Route.useSearch()
  const { user } = Route.useRouteContext()
  const trip = useTripView(tripId)
  const queryClient = useQueryClient()
  const online = useOnline()
  const now = useNow(60_000)
  const bookings = useQuery(bookingsQuery(tripId))
  const contacts = useQuery(contactsQuery(tripId))
  const editor = useContactEditor(trip)
  const flows = useBookingFlows(trip, bookings.data, {
    detailsExtra: (b, close) => (
      <BookingContacts
        contacts={(contacts.data ?? []).filter((c) => c.link?.kind === 'booking' && c.link.id === b.id)}
        online={online}
        onOpen={(c) => {
          close()
          editor.openEdit(c)
        }}
        onAdd={() => {
          close()
          editor.openNew({ kind: 'booking', id: b.id })
        }}
      />
    ),
  })
  const bookingTitle = (id: string) => bookings.data?.find((b) => b.id === id)?.title
  const title = <h2 className="text-display-sm">Tickets &amp; contacts</h2>
  const contactsSection = (
    <ContactsSection
      contacts={contacts}
      tripStartDay={trip.startDay}
      bookingTitle={bookingTitle}
      online={online}
      onOpen={editor.openEdit}
      onAdd={() => editor.openNew()}
    />
  )

  const [onlyMine, setOnlyMine] = React.useState(() => readOnlyMine(user.id))
  const [pastOpen, setPastOpen] = React.useState(false)
  const toggleOnlyMine = (on: boolean) => {
    setOnlyMine(on)
    writeOnlyMine(user.id, on)
  }

  const groups = React.useMemo(
    () => groupBookings(bookings.data ?? [], trip, now, onlyMine ? user.id : null),
    [bookings.data, trip, now, onlyMine, user.id],
  )

  // Opened from a reminder: show that booking's details, once per booking asked for (spec 0012, AC-6).
  const openedFor = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!targetBooking || openedFor.current === targetBooking) return
    const found = bookings.data?.find((b) => b.id === targetBooking)
    if (!found) return
    openedFor.current = targetBooking
    flows.openDetails(found)
  }, [targetBooking, bookings.data, flows])

  // Losing access while here shows the trip's lost access screen.
  React.useEffect(() => {
    if (isLostAccess(bookings.error)) void queryClient.invalidateQueries({ queryKey: ['trip', tripId] })
  }, [bookings.error, queryClient, tripId])

  if (bookings.isPending) {
    return (
      <div role="status" aria-label="Loading bookings" className="flex flex-col gap-6">
        <div className="flex justify-between">
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-11 w-36 rounded-full" />
        </div>
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    )
  }

  if (!bookings.data) {
    if (isLostAccess(bookings.error)) return null
    return (
      <ErrorState
        message={errorText(bookings.error)}
        onRetry={() => void bookings.refetch()}
        retrying={bookings.isFetching}
      />
    )
  }

  if (groups.total === 0) {
    const noContacts = contacts.data !== undefined && contacts.data.length === 0
    return (
      <>
        {title}
        {/* Nothing yet: one line of two small buttons, no big box. */}
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={flows.openCreate}>
            <Plus aria-hidden />
            Add booking
          </Button>
          {noContacts && (
            <Button variant="outline" onClick={() => editor.openNew()} disabled={!online}>
              <Plus aria-hidden />
              Add contact
            </Button>
          )}
        </div>
        {!noContacts && contactsSection}
        {flows.element}
        {editor.element}
      </>
    )
  }

  const { nextUp, later, outside, past } = groups
  const nothingShown = !nextUp && later.length + outside.length + past.length === 0

  return (
    <>
      {title}
      <div className="flex items-center justify-between gap-3">
        <ToggleChip selected={onlyMine} onSelectedChange={toggleOnlyMine}>
          Only mine
        </ToggleChip>
        <Button onClick={flows.openCreate}>
          <Plus aria-hidden />
          Add booking
        </Button>
      </div>

      {nothingShown && (
        <p className="rounded-xl bg-card px-4 py-8 text-center text-body text-muted-foreground shadow-card">
          None of the bookings list you as a traveller.
        </p>
      )}

      {nextUp && (
        <section aria-labelledby="tickets-next" className="flex flex-col gap-1">
          <SectionHeader id="tickets-next" title="Next up" />
          <TicketCard
            type={nextUp.type}
            title={
              <button
                type="button"
                onClick={() => flows.openDetails(nextUp)}
                className="-my-2 rounded-sm py-2 text-left break-words hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {nextUp.title}
              </button>
            }
            from={bookingVenue(nextUp) ? undefined : nextUp.from?.name}
            to={bookingVenue(nextUp) ? undefined : nextUp.to?.name}
            venue={bookingVenue(nextUp)}
            reference={nextUp.reference ?? undefined}
            fields={ticketFields(nextUp)}
            day={nextUp.startDay}
            startAt={nextUp.startAt}
            attachment={
              <Button variant="secondary" onClick={() => flows.openDetails(nextUp)}>
                Details
              </Button>
            }
          />
        </section>
      )}

      {later.length > 0 && <BookingList id="tickets-later" title="Later" list={later} onOpen={flows.openDetails} />}
      {outside.length > 0 && (
        <BookingList id="tickets-outside" title="Outside trip dates" list={outside} onOpen={flows.openDetails} />
      )}

      {contactsSection}

      {past.length > 0 && (
        <section aria-labelledby="tickets-past" className="flex flex-col gap-1">
          <h2 id="tickets-past">
            <button
              type="button"
              aria-expanded={pastOpen}
              aria-controls="tickets-past-list"
              onClick={() => setPastOpen((o) => !o)}
              className="press flex min-h-11 items-center gap-1 rounded-sm px-1 text-label text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {pastOpen ? (
                <ChevronDown className="size-4" aria-hidden />
              ) : (
                <ChevronRight className="size-4" aria-hidden />
              )}
              {`Past · ${past.length}`}
            </button>
          </h2>
          <div id="tickets-past-list" hidden={!pastOpen}>
            {pastOpen && <Rows list={past} onOpen={flows.openDetails} muted />}
          </div>
        </section>
      )}

      {flows.element}
      {editor.element}
    </>
  )
}

function BookingList({
  id,
  title,
  list,
  onOpen,
}: {
  id: string
  title: string
  list: BookingView[]
  onOpen: (b: BookingView) => void
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <SectionHeader id={id} title={title} />
      <Rows list={list} onOpen={onOpen} />
    </section>
  )
}

/** Compact rows: type icon, title, when and the reference (AC-1). */
function Rows({ list, onOpen, muted }: { list: BookingView[]; onOpen: (b: BookingView) => void; muted?: boolean }) {
  return (
    <ListGroup>
      {list.map((b) => (
        <ListRow
          key={b.id}
          asChild
          icon={bookingIcon(b.type)}
          title={b.title}
          meta={[bookingWhen(b), b.reference ? `Ref ${b.reference}` : typeConfig(b.type).label].join(' · ')}
          trailing={<ChevronRight className="size-5" strokeWidth={1.5} aria-hidden />}
          className={cn(muted && 'opacity-75')}
        >
          <button type="button" onClick={() => onOpen(b)} />
        </ListRow>
      ))}
    </ListGroup>
  )
}
