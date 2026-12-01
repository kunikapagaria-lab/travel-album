import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CalendarDays, Flag, Play, Plus, Ticket, Undo2, UserPlus, Users } from 'lucide-react'
import * as React from 'react'
import { ErrorState } from '@/components/empty-state'
import { IconCircle } from '@/components/icon-circle'
import { ListGroup, ListRow } from '@/components/list-row'
import { SectionHeader } from '@/components/section-header'
import { NextUpCard, TodaySkeleton, TodayTimeline } from '@/components/today-parts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Chip } from '@/components/ui/chip'
import { toast } from '@/components/ui/sonner'
import { bookingWhen } from '@/lib/booking-rules'
import { bookingsQuery } from '@/lib/bookings'
import { contactsQuery } from '@/lib/contacts'
import { useNow, useOnline } from '@/lib/hooks'
import { isItemGone, itemsQuery, useSetDone } from '@/lib/items'
import { deriveToday, nextDoneOverride, type TodayModel, type TodayRow } from '@/lib/today'
import { errorText, isLostAccess, useSetStage } from '@/lib/trips'
import { LIMITS } from '../../../../../shared/limits'
import type { TripView } from '../../../../../shared/schema/trip-api'
import { daysBetween, formatDayLabel, formatDayRange, formatShortDay, tripStatusText } from '../../../../../shared/time'
import { useBookingFlows } from '../-booking-parts'
import { useItemFlows } from '../-item-parts'
import { MemberAvatar, roleLabel, TripInviteSheet, useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(itemsQuery(params.tripId))
    void context.queryClient.prefetchQuery(bookingsQuery(params.tripId))
    void context.queryClient.prefetchQuery(contactsQuery(params.tripId))
  },
  component: TodayTab,
})

const UNDO_MS = 6000
type StageValue = 'live' | 'completed' | null

/**
 * Today (spec 0010): a road helper while the trip is live (Next up, today's
 * timeline, ticks), a Day 1 peek while planning, and a finished card after.
 * Everything is worked out on the phone from the cached lists every 30
 * seconds, so the countdown and the stage stay current without a reload (AC-1).
 */
function TodayTab() {
  const { tripId } = Route.useParams()
  const trip = useTripView(tripId)
  const { user } = Route.useRouteContext()
  const online = useOnline()
  const now = useNow(30_000)
  const items = useQuery(itemsQuery(tripId))
  const bookings = useQuery(bookingsQuery(tripId))
  const contacts = useQuery(contactsQuery(tripId))
  const itemFlows = useItemFlows(trip)
  const bookingFlows = useBookingFlows(trip, bookings.data)
  const setDone = useSetDone(tripId)
  const setStage = useSetStage(tripId)
  const [inviting, setInviting] = React.useState(false)

  const model = React.useMemo(
    () =>
      deriveToday({
        trip,
        items: items.data ?? [],
        bookings: bookings.data ?? [],
        contacts: contacts.data ?? [],
        userId: user.id,
        now,
      }),
    [trip, items.data, bookings.data, contacts.data, user.id, now],
  )

  /** Sets the hand stage with a toast whose Undo puts back the old value (AC-2). */
  const changeStage = (next: StageValue, message: string) => {
    // A stored 'planning' never changes the stage (spec 0002), so it undoes to null.
    const before: StageValue = trip.stageOverride === 'planning' ? null : trip.stageOverride
    setStage.mutate(
      { stageOverride: next },
      {
        onSuccess: () =>
          toast(message, {
            duration: UNDO_MS,
            action: {
              label: 'Undo',
              onClick: () => setStage.mutate({ stageOverride: before }, { onError: (e) => toast(errorText(e)) }),
            },
          }),
        onError: (e) => toast(errorText(e)),
      },
    )
  }
  const stageActions = (
    <StageActions
      model={model}
      online={online}
      pending={setStage.isPending}
      onStart={() => changeStage('live', 'Trip started')}
      onEnd={() => changeStage('completed', 'Trip ended')}
      onUndo={() => changeStage(null, 'Back to the dates')}
    />
  )

  const toggle = (row: TodayRow) => {
    if (row.entry.kind !== 'item') return
    setDone.mutate(
      { itemId: row.entry.item.id, doneOverride: nextDoneOverride(row) },
      // A companion deleted it: the list reloads quietly (AC-19).
      { onError: (e) => !isItemGone(e) && !isLostAccess(e) && toast(errorText(e)) },
    )
  }
  const openRow = (row: TodayRow) =>
    row.entry.kind === 'item' ? itemFlows.openEdit(row.entry.item) : bookingFlows.openDetails(row.entry.row.booking)

  const whosGoing = <WhosGoing trip={trip} userId={user.id} onInvite={() => setInviting(true)} />
  const sheets = (
    <>
      {itemFlows.element}
      {bookingFlows.element}
      <TripInviteSheet trip={trip} open={inviting} onOpenChange={setInviting} />
    </>
  )

  const loading = items.isPending || bookings.isPending
  const failed = !loading && (!items.data || !bookings.data)
  const failure = failed ? (
    isLostAccess(items.error) ? null : (
      <ErrorState
        message={errorText(items.error ?? bookings.error)}
        onRetry={() => {
          void items.refetch()
          void bookings.refetch()
        }}
        retrying={items.isFetching || bookings.isFetching}
      />
    )
  ) : null

  if (model.stage === 'completed') {
    return (
      <>
        <FinishedCard trip={trip} today={model.today} actions={stageActions} />
        {whosGoing}
        {sheets}
      </>
    )
  }

  if (model.stage === 'planning') {
    const day1 = model.days[0]
    return (
      <>
        <PlanningCard trip={trip} today={model.today} actions={stageActions} onInvite={() => setInviting(true)} />
        {loading ? (
          <TodaySkeleton />
        ) : (
          (failure ?? (
            <>
              {day1 && (
                <Day1Peek
                  tripId={tripId}
                  label={`Day 1 · ${formatDayLabel(day1.day)}`}
                  rows={day1.rows.slice(0, 3)}
                  categories={trip.categories}
                  online={online}
                  onOpen={openRow}
                />
              )}
              {model.ticket && (
                <section aria-labelledby="today-ticket" className="flex flex-col gap-3">
                  <SectionHeader id="today-ticket" title="Your next ticket" />
                  <ListGroup>
                    <ListRow asChild icon={Ticket} title={model.ticket.title} meta={bookingWhen(model.ticket)}>
                      <button type="button" onClick={() => bookingFlows.openDetails(model.ticket!)} />
                    </ListRow>
                  </ListGroup>
                </section>
              )}
            </>
          ))
        )}
        {whosGoing}
        {sheets}
      </>
    )
  }

  // Live (AC-4): Next up, the day's timeline, then a slim status line.
  return (
    <>
      {loading ? (
        <TodaySkeleton />
      ) : (
        (failure ?? (
          <LiveToday
            trip={trip}
            model={model}
            online={online}
            onToggle={toggle}
            onOpen={openRow}
            onOpenTicket={bookingFlows.openDetails}
            onAdd={(day) => itemFlows.openCreate(day)}
          />
        ))
      )}
      <StatusLine trip={trip} model={model} actions={stageActions} />
      {sheets}
    </>
  )
}

function LiveToday({
  trip,
  model,
  online,
  onToggle,
  onOpen,
  onOpenTicket,
  onAdd,
}: {
  trip: TripView
  model: TodayModel
  online: boolean
  onToggle: (row: TodayRow) => void
  onOpen: (row: TodayRow) => void
  onOpenTicket: Parameters<typeof NextUpCard>[0]['onOpenTicket']
  onAdd: (day: string) => void
}) {
  const shown = model.shownDay
  const nextId = React.useId()
  const dayId = React.useId()
  const rolledLabel =
    model.rolled && model.nextUp ? (daysBetween(model.today, model.nextUp.day) === 1 ? 'Tomorrow' : formatDayLabel(model.nextUp.day)) : null
  const dayTitle = shown ? (model.liveEarly ? `Starts ${formatDayLabel(shown.day)}` : `Today · Day ${shown.number} · ${formatDayLabel(shown.day)}`) : 'Today'

  return (
    <>
      <section aria-labelledby={nextId}>
        <NextUpCard
          headingId={nextId}
          next={model.nextUp}
          dayLabel={rolledLabel}
          then={model.then}
          ticket={model.ticket}
          contact={model.contact}
          directions={model.directions}
          categories={trip.categories}
          onOpen={onOpen}
          onOpenTicket={onOpenTicket}
        />
      </section>

      {shown && (
        <section aria-labelledby={dayId} className="flex flex-col gap-3">
          <SectionHeader
            id={dayId}
            title={dayTitle}
            action={
              <Button variant="ghost" onClick={() => onAdd(shown.day)}>
                <Plus aria-hidden />
                Add
              </Button>
            }
          />
          {shown.rows.length === 0 ? (
            <Card className="gap-4 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-4">
                <IconCircle icon={CalendarDays} size="lg" />
                <div className="flex flex-1 flex-col gap-0.5">
                  <p className="text-heading">Nothing planned today</p>
                  <p className="text-body-sm text-muted-foreground">A free day. Add something if plans come up.</p>
                </div>
              </div>
              <Button variant="secondary" className="self-start sm:self-auto" onClick={() => onAdd(shown.day)}>
                <Plus aria-hidden />
                Add to today
              </Button>
            </Card>
          ) : (
            <TodayTimeline
              rows={shown.rows}
              categories={trip.categories}
              online={online}
              onToggle={onToggle}
              onOpenItem={onOpen}
              onOpenBooking={onOpen}
            />
          )}
        </section>
      )}
    </>
  )
}

/** The hand stage actions for the current stage (AC-2, AC-3). Nothing for a trip finished by its dates. */
function StageActions({
  model,
  pending,
  onStart,
  onEnd,
  onUndo,
}: {
  model: Pick<TodayModel, 'stage' | 'handSet'>
  online: boolean
  pending: boolean
  onStart: () => void
  onEnd: () => void
  onUndo: () => void
}) {
  const disabled = pending
  const undo = model.handSet && (
    <Button variant="ghost" onClick={onUndo} disabled={disabled}>
      <Undo2 aria-hidden />
      Undo
      <span className="sr-only"> and go back to the trip dates</span>
    </Button>
  )
  if (model.stage === 'planning') {
    return (
      <Button variant="secondary" onClick={onStart} disabled={disabled}>
        <Play aria-hidden />
        Start trip now
      </Button>
    )
  }
  if (model.stage === 'live') {
    return (
      <div className="flex flex-wrap gap-2">
        {undo}
        <Button variant="secondary" onClick={onEnd} disabled={disabled}>
          <Flag aria-hidden />
          End trip now
        </Button>
      </div>
    )
  }
  return undo || null
}

/** The slim line under a live day: where the trip stands and the stage actions (AC-4). */
function StatusLine({ trip, model, actions }: { trip: TripView; model: TodayModel; actions: React.ReactNode }) {
  return (
    <Card className="gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Chip variant="success">{model.liveEarly ? 'Started early' : 'Happening now'}</Chip>
        </div>
        <p className="text-heading">{tripStatusText(trip.startDay, trip.endDay, model.today)}</p>
        <p className="text-body-sm text-muted-foreground">{formatDayRange(trip.startDay, trip.endDay, model.today)}</p>
      </div>
      {actions}
    </Card>
  )
}

const dayCount = (trip: Pick<TripView, 'startDay' | 'endDay'>) => {
  const n = daysBetween(trip.startDay, trip.endDay) + 1
  return `${n} ${n === 1 ? 'day' : 'days'}`
}

/** Before the trip (AC-15): where it stands, Start trip now, Invite. */
function PlanningCard({ trip, today, actions, onInvite }: { trip: TripView; today: string; actions: React.ReactNode; onInvite: () => void }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id}>
      <Card className="gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <Chip variant="neutral" className="self-start">
            Planning
          </Chip>
          <h2 id={id} className="text-display">
            {tripStatusText(trip.startDay, trip.endDay, today)}
          </h2>
          <p className="text-body text-muted-foreground">
            {formatDayRange(trip.startDay, trip.endDay, today)} · {dayCount(trip)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {actions}
          <Button onClick={onInvite}>
            <UserPlus aria-hidden />
            Invite
          </Button>
        </div>
      </Card>
    </section>
  )
}

/** After the trip (AC-16), until the trip summary (#18) replaces it. */
function FinishedCard({ trip, today, actions }: { trip: TripView; today: string; actions: React.ReactNode }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id}>
      <Card className="gap-5">
        <div className="flex flex-col gap-2">
          <Chip variant="neutral" className="self-start">
            Finished
          </Chip>
          <h2 id={id} className="text-display">
            Trip finished
          </h2>
          <p className="text-body text-muted-foreground">
            {formatDayRange(trip.startDay, trip.endDay, today)} · {dayCount(trip)} · Ended {formatShortDay(trip.endDay, today)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <Link to="/trips/$tripId/plan" params={{ tripId: trip.id }}>
              <CalendarDays aria-hidden />
              See the plan
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/trips/$tripId/tickets" params={{ tripId: trip.id }}>
              <Ticket aria-hidden />
              Tickets & contacts
            </Link>
          </Button>
          {actions}
        </div>
      </Card>
    </section>
  )
}

/** Day 1's first rows, read only, with a link to the full plan (AC-15). */
function Day1Peek({
  tripId,
  label,
  rows,
  categories,
  online,
  onOpen,
}: {
  tripId: string
  label: string
  rows: TodayRow[]
  categories: TripView['categories']
  online: boolean
  onOpen: (row: TodayRow) => void
}) {
  const id = React.useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <SectionHeader
        id={id}
        title={label}
        action={
          <Button asChild variant="ghost">
            <Link to="/trips/$tripId/plan" params={{ tripId }}>
              See full plan
            </Link>
          </Button>
        }
      />
      {rows.length === 0 ? (
        <Card className="flex-row items-center gap-4">
          <IconCircle icon={CalendarDays} size="lg" />
          <p className="flex-1 text-body text-muted-foreground">Nothing planned for Day 1 yet. Start in the Plan tab.</p>
        </Card>
      ) : (
        <TodayTimeline rows={rows} categories={categories} readOnly online={online} onOpenItem={onOpen} onOpenBooking={onOpen} />
      )}
    </section>
  )
}

/** Who's going, with Invite (spec 0005, AC-4). Shown while planning and once finished; on More while live. */
function WhosGoing({ trip, userId, onInvite }: { trip: TripView; userId: string; onInvite: () => void }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <SectionHeader
        id={id}
        title={`Who's going · ${trip.members.length}`}
        action={
          <Button variant="ghost" onClick={onInvite}>
            <UserPlus aria-hidden />
            Invite
          </Button>
        }
      />
      <ListGroup>
        {trip.members.map((m) => (
          <ListRow
            key={m.userId}
            leading={<MemberAvatar member={m} />}
            title={m.userId === userId ? `${m.name} (you)` : m.name}
            meta={roleLabel(m.role)}
          />
        ))}
      </ListGroup>
      {trip.members.length === 1 && (
        <Card className="flex-row items-center gap-4">
          <IconCircle icon={Users} size="lg" />
          <div className="flex flex-1 flex-col gap-0.5">
            <p className="text-heading">Planning is better together</p>
            <p className="text-body-sm text-muted-foreground">
              Send one link and up to {LIMITS.members - 1} friends can join and plan with you.
            </p>
          </div>
        </Card>
      )}
    </section>
  )
}
