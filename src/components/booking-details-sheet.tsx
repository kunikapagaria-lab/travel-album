import { MapPin, Pencil, Trash2 } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { BookingFiles } from '@/components/booking-files'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { TicketCard } from '@/components/ticket-card'
import { Button } from '@/components/ui/button'
import { bookingEndWhen, bookingVenue, bookingWhen, ticketFields, travellerNames, typeConfig } from '@/lib/bookings'
import { formatCost } from '@/lib/plan'
import { mapsHref } from '../../shared/place'
import type { BookingView } from '../../shared/schema/booking-api'
import type { Place } from '../../shared/primitives'

type BookingDetailsSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  booking: BookingView
  members: readonly { userId: string; name: string }[]
  currency: string
  /** The trip's last day, for whether its files are past cleanup (spec 0011, AC-18). */
  tripEndDay: string
  online: boolean
  onEdit: () => void
  onDelete: () => void
  /** Extra content under the fields, e.g. the linked contacts (spec 0009, AC-9). */
  extra?: React.ReactNode
  /** The Photos row (spec 0016, AC-21). */
  photos?: React.ReactNode
}

/**
 * One booking with every filled field (spec 0007, AC-6): the ticket card with
 * the reference in large type and a copy button, then times, places, price,
 * travellers and notes, then the files (AC-9). Edit and Delete at the bottom.
 */
export function BookingDetailsSheet({
  open,
  onOpenChange,
  booking: b,
  members,
  currency,
  tripEndDay,
  online,
  onEdit,
  onDelete,
  extra,
  photos,
}: BookingDetailsSheetProps) {
  const config = typeConfig(b.type)
  const venue = bookingVenue(b)
  const names = travellerNames(b, members)
  const end = bookingEndWhen(b)
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: config.startLabel, value: withZone(bookingWhen(b), b.startAt) },
    ...(end ? [{ label: config.endLabel, value: withZone(end, b.endAt) }] : []),
    ...(b.from && config.fromLabel ? [{ label: config.fromLabel, value: <PlaceValue place={b.from} /> }] : []),
    ...(b.to && config.toLabel ? [{ label: config.toLabel, value: <PlaceValue place={b.to} /> }] : []),
    ...(b.provider ? [{ label: 'Booked with', value: b.provider }] : []),
    ...(b.price ? [{ label: 'Price', value: formatCost(b.price, currency) }] : []),
    {
      label: names.length === 1 ? 'Traveller' : 'Travellers',
      value: names.length > 0 ? names.join(', ') : 'Nobody in the trip now',
    },
    ...(b.notes.trim() ? [{ label: 'Notes', value: <span className="whitespace-pre-line">{b.notes}</span> }] : []),
  ]

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={config.label}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-destructive" onClick={onDelete}>
            <Trash2 aria-hidden />
            Delete
          </Button>
          <Button onClick={onEdit}>
            <Pencil aria-hidden />
            Edit
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <TicketCard
          type={b.type}
          title={<span className="break-words">{b.title}</span>}
          from={venue ? undefined : b.from?.name}
          to={venue ? undefined : b.to?.name}
          venue={venue}
          reference={b.reference ?? undefined}
          fields={ticketFields(b)}
          day={b.startDay}
          startAt={b.startAt}
          className="bg-muted/40 shadow-none"
        />

        <dl className="flex flex-col divide-y divide-border">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[7.5rem_1fr] gap-3 py-3 first:pt-0">
              <dt className="text-body-sm font-medium text-muted-foreground">{r.label}</dt>
              <dd className="min-w-0 text-body break-words">{r.value}</dd>
            </div>
          ))}
        </dl>

        <BookingFiles booking={b} online={online} tripEndDay={tripEndDay} />

        {extra}

        {photos}

        {!online && <FormMessage tone="note">Adding or deleting files needs a connection.</FormMessage>}
      </div>
    </ResponsiveSheet>
  )
}

function withZone(text: string, moment: string | null) {
  return moment ? (
    <>
      {text} <span className="text-body-sm text-muted-foreground">India time</span>
    </>
  ) : (
    text
  )
}

function PlaceValue({ place }: { place: Place }) {
  const href = mapsHref(place)
  return (
    <span className="flex flex-col gap-0.5">
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-2 inline-flex max-w-full items-center gap-1.5 rounded-sm py-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <MapPin className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <span className="break-words">{place.name}</span>
          <span className="sr-only"> (opens Maps)</span>
        </a>
      ) : (
        place.name
      )}
      {place.address && <span className="text-body-sm text-muted-foreground">{place.address}</span>}
    </span>
  )
}
