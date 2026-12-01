import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { CalendarDays } from 'lucide-react'
import * as React from 'react'
import { DayChips, type DayChip } from '@/components/day-chips'
import { DaySheet } from '@/components/day-sheet'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { PlanSection } from '@/components/plan-day'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { bookingsQuery } from '@/lib/bookings'
import { useNow, useOnline } from '@/lib/hooks'
import { isItemGone, itemsQuery, useMoveItem, useSetDayDetails } from '@/lib/items'
import { daySectionId, layoutPlan, neighboursAfterMove } from '@/lib/plan'
import { itemDoneRule } from '@/lib/today'
import { errorText, isLostAccess } from '@/lib/trips'
import type { ItemView } from '../../../../../shared/schema/item-api'
import { formatDayLabel, todayIst } from '../../../../../shared/time'
import { useContactEditor } from '@/components/contact-editor'
import { BookingContacts } from '@/components/contact-sections'
import { contactsQuery } from '@/lib/contacts'
import { useBookingFlows } from '../-booking-parts'
import { useItemFlows } from '../-item-parts'
import { useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/plan')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(itemsQuery(params.tripId))
    void context.queryClient.prefetchQuery(bookingsQuery(params.tripId))
    void context.queryClient.prefetchQuery(contactsQuery(params.tripId))
  },
  // A reminder opens the plan on its day (spec 0012, AC-6).
  validateSearch: (search: Record<string, unknown>): { day?: string } =>
    typeof search.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(search.day) ? { day: search.day } : {},
  component: PlanTab,
})

/**
 * Plan (spec 0006): every trip day in one scroll with day chips, items in
 * timeline order, a Not scheduled list at the end, and the sheets to add,
 * edit and delete items and name days. Anyone in the trip can edit.
 */
function PlanTab() {
  const { tripId } = Route.useParams()
  const { day: targetDay } = Route.useSearch()
  const trip = useTripView(tripId)
  const queryClient = useQueryClient()
  const online = useOnline()
  const now = useNow(60_000)
  const today = todayIst(now)
  const items = useQuery(itemsQuery(tripId))
  // Bookings show as read only rows (spec 0007, AC-11); the plan does not wait for them.
  const bookings = useQuery(bookingsQuery(tripId))
  // Contacts linked to a day show as chips under it (spec 0009, AC-10).
  const contacts = useQuery(contactsQuery(tripId))
  const contactEditor = useContactEditor(trip)
  const bookingFlows = useBookingFlows(trip, bookings.data, {
    detailsExtra: (b, close) => (
      <BookingContacts
        contacts={(contacts.data ?? []).filter((c) => c.link?.kind === 'booking' && c.link.id === b.id)}
        online={online}
        onOpen={(c) => {
          close()
          contactEditor.openEdit(c)
        }}
        onAdd={() => {
          close()
          contactEditor.openNew({ kind: 'booking', id: b.id })
        }}
      />
    ),
  })
  const contactsOfDay = (day: string) => (contacts.data ?? []).filter((c) => c.link?.kind === 'day' && c.link.day === day)

  const itemFlows = useItemFlows(trip)
  const { openCreate, openEdit, deleteItem } = itemFlows
  const move = useMoveItem(tripId)
  const setDay = useSetDayDetails(tripId)

  const [daySheet, setDaySheet] = React.useState<{ day: string; label: string } | null>(null)
  const [daySheetOpen, setDaySheetOpen] = React.useState(false)
  const [activeDay, setActiveDay] = React.useState<string | null | undefined>(undefined)

  const layout = React.useMemo(() => layoutPlan(trip, items.data ?? [], bookings.data ?? []), [trip, items.data, bookings.data])
  // Done marks follow the shared rule (spec 0010, AC-8), checked again each minute.
  const doneRule = React.useMemo(() => itemDoneRule(layout.days, now), [layout.days, now])
  const chips = React.useMemo<DayChip[]>(
    () => [
      ...layout.days.map((d) => ({
        day: d.day,
        label: formatDayLabel(d.day).replace(/ \w+$/, ''),
        sub: `Day ${d.number}`,
        isToday: d.day === today,
      })),
      { day: null, label: 'Ideas', sub: `${layout.notScheduled.length}` },
    ],
    [layout, today],
  )

  // Losing access while here shows the trip's lost access screen (AC-13).
  React.useEffect(() => {
    if (isLostAccess(items.error)) void queryClient.invalidateQueries({ queryKey: ['trip', tripId] })
  }, [items.error, queryClient, tripId])

  // While the trip is live, open on today (AC-1). Once per visit.
  const scrolled = React.useRef(false)
  React.useEffect(() => {
    if (scrolled.current || !items.data) return
    scrolled.current = true
    if (targetDay) return
    if (trip.stage === 'live' && today >= trip.startDay && today <= trip.endDay) {
      document.getElementById(daySectionId(today))?.scrollIntoView({ block: 'start' })
    }
  }, [items.data, trip.stage, trip.startDay, trip.endDay, today, targetDay])

  // Opened from a reminder: scroll to its day, each time a different day is asked for (spec 0012, AC-6).
  const jumpedTo = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!targetDay || !items.data || jumpedTo.current === targetDay) return
    jumpedTo.current = targetDay
    document.getElementById(daySectionId(targetDay))?.scrollIntoView({ block: 'start' })
  }, [targetDay, items.data])

  // Highlight the chip of the day in view.
  React.useEffect(() => {
    if (!items.data) return
    const sections = [...layout.days.map((d) => d.day), null].map((d) => document.getElementById(daySectionId(d)))
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (top) setActiveDay(top.target.id === daySectionId(null) ? null : top.target.id.replace('plan-day-', ''))
      },
      { rootMargin: '-80px 0px -55% 0px' },
    )
    for (const s of sections) if (s) observer.observe(s)
    return () => observer.disconnect()
  }, [items.data, layout.days])

  const jump = (day: string | null) => {
    setActiveDay(day)
    document.getElementById(daySectionId(day))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const moveItem = (itemId: string, order: ItemView[]) => {
    move.mutate(
      { itemId, order, ...neighboursAfterMove(order, itemId) },
      {
        onError: (e) => {
          if (!isItemGone(e)) toast(`Couldn't move it. ${errorText(e)}`)
        },
      },
    )
  }

  const openDay = (day: string, label: string) => {
    setDaySheet({ day, label })
    setDaySheetOpen(true)
  }

  if (items.isPending) {
    return (
      <div role="status" aria-label="Loading the plan" className="flex flex-col gap-6">
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-16 shrink-0 rounded-full" />
          ))}
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-3">
            <Skeleton className="h-8 w-40 rounded-sm" />
            <Skeleton className="h-40 rounded-xl" />
          </div>
        ))}
      </div>
    )
  }

  if (!items.data) {
    if (isLostAccess(items.error)) return null
    return <ErrorState message={errorText(items.error)} onRetry={() => void items.refetch()} retrying={items.isFetching} />
  }

  const firstDay = layout.days[0]?.day ?? null
  const sheetDayLabel = daySheet?.label ?? ''
  const dayDetail = daySheet ? trip.days[daySheet.day] : undefined

  return (
    <>
      <DayChips chips={chips} active={activeDay} onJump={jump} className="-mb-4" />


      {items.data.length === 0 && (bookings.data?.length ?? 0) === 0 && (
        <EmptyState
          icon={CalendarDays}
          title="Start the plan"
          description="Add what you'll do each day: sights, meals, stays and transfers. Everyone in the trip can add and change things."
          action={
            <Button onClick={() => openCreate(firstDay)}>
              Add your first plan
            </Button>
          }
          className="rounded-xl bg-card py-10 shadow-card"
        />
      )}

      {layout.days.map((d) => {
        const detail = trip.days[d.day]
        const label = `Day ${d.number}`
        return (
          <PlanSection
            key={d.day}
            id={daySectionId(d.day)}
            heading={label}
            subheading={formatDayLabel(d.day)}
            title={detail?.title}
            note={detail?.note}
            isToday={d.day === today}
            continuing={d.continuing.filter((e): e is typeof e & { part: { n: number; of: number } } => e.part !== null)}
            timed={d.timed}
            untimed={d.untimed}
            continuingBookings={d.continuingBookings}
            timedBookings={d.timedBookings}
            untimedBookings={d.untimedBookings}
            onOpenBooking={(row) => bookingFlows.openDetails(row.booking)}
            categories={trip.categories}
            currency={trip.currency}
            online={online}
            emptyText="Nothing planned yet"
            onAdd={() => openCreate(d.day)}
            onEditDay={() => openDay(d.day, `${label} · ${formatDayLabel(d.day)}`)}
            onOpenItem={openEdit}
            onDeleteItem={deleteItem}
            onMove={moveItem}
            done={doneRule.done}
            contacts={contactsOfDay(d.day)}
            onOpenContact={contactEditor.openEdit}
            onAddContact={() => contactEditor.openNew({ kind: 'day', day: d.day })}
          />
        )
      })}

      <PlanSection
        id={daySectionId(null)}
        heading="Not scheduled"
        subheading="Ideas without a day yet"
        untimed={layout.notScheduled}
        categories={trip.categories}
        currency={trip.currency}
        online={online}
        emptyText="Park ideas here until you pick a day."
        onAdd={() => openCreate(null)}
        onOpenItem={openEdit}
        onDeleteItem={deleteItem}
        onMove={moveItem}
      />

      {itemFlows.element}
      {bookingFlows.element}
      {contactEditor.element}

      {daySheet && (
        <DaySheet
          open={daySheetOpen}
          onOpenChange={setDaySheetOpen}
          dayLabel={sheetDayLabel}
          initial={{ title: dayDetail?.title ?? '', note: dayDetail?.note ?? '' }}
          online={online}
          onSave={async (details) => {
            await setDay.mutateAsync({ day: daySheet.day, details })
          }}
        />
      )}
    </>
  )
}
