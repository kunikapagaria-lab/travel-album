import { Check, Circle, Flag, MapPin, Navigation, Phone, Ticket, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { Countdown } from '@/components/countdown'
import { IconCircle } from '@/components/icon-circle'
import { TimelineRow } from '@/components/timeline-row'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { typeConfig } from '@/lib/bookings'
import { callHref } from '@/lib/contact-rules'
import { bookingIcon, categoryIcon } from '@/lib/icons'
import { categoryOf } from '@/lib/plan'
import type { TodayRow } from '@/lib/today'
import { cn } from '@/lib/utils'
import { mapsHref } from '../../shared/place'
import type { BookingView, ContactView } from '../../shared/schema/index'
import type { Category } from '../../shared/schema/trip'
import { formatTimeIst } from '../../shared/time'

/*
 * The Today tab's pieces (spec 0010). Plain props only; the route works out
 * the model with deriveToday and passes it in.
 */

const entryTitle = (r: TodayRow) => (r.entry.kind === 'item' ? r.entry.item.title : r.entry.row.title)

function entryIcon(r: TodayRow, categories: readonly Category[]): LucideIcon {
  if (r.entry.kind === 'booking') return bookingIcon(r.entry.row.booking.type)
  return categoryIcon(categoryOf(categories, r.entry.item.categoryId)?.icon)
}

const entryPlace = (r: TodayRow) => (r.entry.kind === 'item' ? r.entry.item.place : r.entry.row.booking.from)

type NextUpCardProps = {
  next: TodayRow | null
  /** "Tomorrow" or "Sat 5 Dec" when Next up is on a later day (AC-6). */
  dayLabel: string | null
  then: TodayRow | null
  ticket: BookingView | null
  contact: ContactView | null
  directions: string | null
  categories: readonly Category[]
  onOpen: (row: TodayRow) => void
  onOpenTicket: (booking: BookingView) => void
  headingId: string
}

/**
 * The hero of a live day (AC-5, AC-6, AC-10, AC-11, AC-12): what's next, the
 * countdown, what follows, and one tap to the ticket, a call and directions.
 */
export function NextUpCard({ next, dayLabel, then, ticket, contact, directions, categories, onOpen, onOpenTicket, headingId }: NextUpCardProps) {
  if (!next) {
    return (
      <Card className="flex-row items-center gap-4">
        <IconCircle icon={Flag} size="xl" />
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="text-display-sm">
            That's everything planned
          </h2>
          <p className="text-body text-muted-foreground">Nothing else is on the plan for this trip. Enjoy the rest of it.</p>
        </div>
      </Card>
    )
  }

  const place = entryPlace(next)
  const at = next.entry.at
  const label = next.now ? 'Now' : dayLabel ? `Next up · ${dayLabel}` : 'Next up'
  const meta = next.entry.kind === 'booking' ? typeConfig(next.entry.row.booking.type).label : null

  return (
    <Card className="gap-5 sm:p-6">
      <div className="flex items-start gap-4">
        <IconCircle icon={entryIcon(next, categories)} size="xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className={cn('text-label', next.now ? 'text-primary' : 'text-muted-foreground')}>{label}</p>
          <h2 id={headingId} className="text-display-sm break-words">
            <button
              type="button"
              onClick={() => onOpen(next)}
              className="rounded-sm text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {entryTitle(next)}
            </button>
          </h2>
          {(place || meta) && (
            <p className="flex min-w-0 items-center gap-1.5 text-body text-muted-foreground">
              {place && <MapPin className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />}
              <span className="truncate">{[place?.name, meta].filter(Boolean).join(' · ')}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {at ? (
          <>
            <Countdown target={at} size="data-xl" />
            <span className="text-body text-muted-foreground">
              {next.now ? 'started at' : 'at'} <time dateTime={at}>{formatTimeIst(at)}</time>
            </span>
          </>
        ) : (
          <span className="text-data">{dayLabel ? `Any time ${dayLabel === 'Tomorrow' ? 'tomorrow' : `on ${dayLabel}`}` : 'Any time today'}</span>
        )}
      </div>

      {then && then.entry.at && (
        <p className="flex flex-wrap items-baseline gap-x-2 border-t border-border pt-4 text-body">
          <span className="text-label text-muted-foreground">Then</span>
          <span className="font-medium">{entryTitle(then)}</span>
          <Countdown target={then.entry.at} className="text-muted-foreground" />
        </p>
      )}

      {(ticket || contact || directions) && (
        <div className="flex flex-wrap gap-2">
          {ticket && (
            <Button variant="secondary" onClick={() => onOpenTicket(ticket)}>
              <Ticket aria-hidden />
              Ticket
              <span className="sr-only">: {ticket.title}</span>
            </Button>
          )}
          {contact && (
            <Button asChild variant="secondary">
              <a href={callHref(contact.phone)}>
                <Phone aria-hidden />
                Call {contact.name}
              </a>
            </Button>
          )}
          {directions && (
            <Button asChild variant="secondary">
              <a href={directions} target="_blank" rel="noopener noreferrer">
                <Navigation aria-hidden />
                Directions
                <span className="sr-only"> (opens Maps)</span>
              </a>
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}

type TodayTimelineProps = {
  rows: readonly TodayRow[]
  categories: readonly Category[]
  /** No check buttons and no Now highlight (the Day 1 peek, AC-15). */
  readOnly?: boolean
  online: boolean
  onToggle?: (row: TodayRow) => void
  onOpenItem: (row: TodayRow) => void
  onOpenBooking: (row: TodayRow) => void
}

/** A day's rows as Plan shows them, with done marks, the Now row and the check buttons (AC-7, AC-9). */
export function TodayTimeline({ rows, categories, readOnly, online, onToggle, onOpenItem, onOpenBooking }: TodayTimelineProps) {
  return (
    <div className="rounded-xl bg-card px-3 shadow-card sm:px-4">
      <ol className="flex flex-col">
        {rows.map((r) => (
          <li key={r.entry.key} className="group/timeline">
            <TodayTimelineRow
              row={r}
              categories={categories}
              readOnly={readOnly}
              online={online}
              onToggle={onToggle}
              onOpen={r.entry.kind === 'item' ? onOpenItem : onOpenBooking}
            />
          </li>
        ))}
      </ol>
    </div>
  )
}

function partLabel(part: { n: number; of: number }) {
  return (
    <>
      <span aria-hidden>{`Day ${part.n}/${part.of}`}</span>
      <span className="sr-only">{`Day ${part.n} of ${part.of}`}</span>
    </>
  )
}

function TodayTimelineRow({
  row,
  categories,
  readOnly,
  online,
  onToggle,
  onOpen,
}: {
  row: TodayRow
  categories: readonly Category[]
  readOnly?: boolean
  online: boolean
  onToggle?: (row: TodayRow) => void
  onOpen: (row: TodayRow) => void
}) {
  const title = entryTitle(row)
  const { entry } = row
  const place = entryPlace(row)
  const href = entry.kind === 'item' && place ? mapsHref(place) : null

  let timeLabel: React.ReactNode
  if (entry.kind === 'item' && entry.part) timeLabel = partLabel(entry.part)
  if (entry.kind === 'booking' && entry.row.part) timeLabel = partLabel(entry.row.part)
  if (entry.kind === 'booking' && entry.row.allDay) timeLabel = 'All day'

  const meta =
    entry.kind === 'booking'
      ? [typeConfig(entry.row.booking.type).label, entry.row.booking.reference ? `Ref ${entry.row.booking.reference}` : null].filter(Boolean).join(' · ')
      : categoryOf(categories, entry.item.categoryId)?.name

  return (
    <TimelineRow
      startAt={timeLabel ? null : entry.at}
      endAt={entry.kind === 'item' && !entry.part ? entry.item.endAt : null}
      timeLabel={timeLabel}
      icon=""
      iconComponent={entryIcon(row, categories)}
      done={row.done}
      now={!readOnly && row.now}
      title={
        <button
          type="button"
          onClick={() => onOpen(row)}
          className="-my-2 rounded-sm py-2 text-left break-words hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {title}
        </button>
      }
      place={
        place && entry.kind === 'item' && href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="-my-3 inline-flex max-w-full items-center gap-1.5 rounded-sm py-3 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <MapPin className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
            <span className="truncate">{place.name}</span>
            <span className="sr-only"> (opens Maps)</span>
          </a>
        ) : undefined
      }
      meta={meta || undefined}
      trailing={
        !readOnly && entry.kind === 'item' && onToggle ? (
          <Button
            variant="ghost"
            size="icon"
            aria-pressed={row.done}
            aria-label={row.done ? `Mark ${title} not done` : `Mark ${title} done`}
            disabled={!online}
            onClick={() => onToggle(row)}
            className={cn('-mt-1 shrink-0', row.done ? 'text-primary' : 'text-muted-foreground')}
          >
            {row.done ? <Check strokeWidth={2.5} aria-hidden /> : <Circle strokeWidth={1.5} aria-hidden />}
          </Button>
        ) : undefined
      }
    />
  )
}

/** Loading placeholders for the Next up card and the timeline (AC-20). */
export function TodaySkeleton() {
  return (
    <div role="status" aria-label="Loading today" className="flex flex-col gap-8">
      <Skeleton className="h-56 rounded-xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32 rounded-sm" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    </div>
  )
}
