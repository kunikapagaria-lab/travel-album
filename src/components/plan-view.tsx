import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, SlidersHorizontal } from 'lucide-react'
import * as React from 'react'
import { DayChips, type DayChip } from '@/components/day-chips'
import { ErrorState } from '@/components/empty-state'
import { ListGroup, ListRow } from '@/components/list-row'
import { MoveDaySheet } from '@/components/move-day-sheet'
import { PlanSection } from '@/components/plan-day'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { bookingsQuery } from '@/lib/bookings'
import { useNow, useOnline } from '@/lib/hooks'
import { isItemGone, itemsQuery, useMoveItem, useSetDayDetails, useUpdateItem } from '@/lib/items'
import { backToPlace, daySectionId, layoutPlan, neighboursAfterMove } from '@/lib/plan'
import { itemDoneRule } from '@/lib/today'
import { errorText, isLostAccess } from '@/lib/trips'
import type { ItemView } from '../../shared/schema/item-api'
import { formatDayLabel, todayIst } from '../../shared/time'
import { useContactEditor } from '@/components/contact-editor'
import { BookingContacts } from '@/components/contact-sections'
import { contactsQuery } from '@/lib/contacts'
import { useBookingFlows } from '@/routes/_app/trips/-booking-parts'
import { useItemFlows } from '@/routes/_app/trips/-item-parts'
import { useTripView } from '@/routes/_app/trips/-trip-parts'

/**
 * Plan (spec 0006), also the Today tab of a trip that has not started: one trip day at a time, picked with the day chips or by
 * swiping, items in timeline order, an Ideas list for items without a day, and
 * the sheets to add, edit and delete items and name days. Anyone in the trip
 * can edit.
 */
export function PlanView({ tripId, targetDay }: { tripId: string; targetDay?: string }) {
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
  const contactsOfDay = (day: string) =>
    (contacts.data ?? []).filter((c) => c.link?.kind === 'day' && c.link.day === day)

  const itemFlows = useItemFlows(trip)
  const { openCreate, deleteItem, renderEditor } = itemFlows
  const move = useMoveItem(tripId)
  const updateItem = useUpdateItem(tripId)
  const setDay = useSetDayDetails(tripId)
  // The item whose "Move to another day" sheet is open.
  const [moving, setMoving] = React.useState<ItemView | null>(null)
  // The pencil on a day turns edit mode on; while it is on, Trip settings shows at the top.
  const [planEditing, setPlanEditing] = React.useState(false)

  // The day you picked: null is Ideas, undefined means you have not picked, so the default shows.
  const [picked, setPicked] = React.useState<string | null | undefined>(undefined)

  const layout = React.useMemo(
    () => layoutPlan(trip, items.data ?? [], bookings.data ?? []),
    [trip, items.data, bookings.data],
  )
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

  // A reminder opens the plan on its day, each time a different day is asked for (spec 0012, AC-6).
  React.useEffect(() => {
    if (targetDay) setPicked(targetDay)
  }, [targetDay])

  // The day shown: the one you picked, else the reminder's day, else today once the trip's days have begun, else the
  // first day. Today is checked each minute, so the day moves on by itself at midnight.
  const dayKeys = layout.days.map((d) => d.day)
  const liveToday = today >= trip.startDay && today <= trip.endDay ? today : null
  const firstShown =
    (targetDay && dayKeys.includes(targetDay) ? targetDay : null) ??
    (liveToday && dayKeys.includes(liveToday) ? liveToday : null) ??
    dayKeys[0] ??
    null
  const shownDay = picked === null || (picked !== undefined && dayKeys.includes(picked)) ? picked : firstShown

  const jump = (day: string | null) => setPicked(day)

  /** One step along the chips: the days in order, then Ideas. */
  const step = (by: 1 | -1) => {
    const row = [...dayKeys, null]
    const at = row.indexOf(shownDay)
    const next = row[at + by]
    if (at >= 0 && next !== undefined) setPicked(next)
  }
  const swipe = React.useRef<{ x: number; y: number } | null>(null)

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

  /** Moves an item to another day (or to Not scheduled) and offers Undo. The server keeps its time and length. */
  const moveToDay = (item: ItemView, day: string | null) => {
    setMoving(null)
    const where = day ? formatDayLabel(day) : 'Not scheduled'
    updateItem.mutate(
      { itemId: item.id, patch: { startDay: day } },
      {
        onSuccess: () => {
          toast(`Moved to ${where}`, {
            duration: 6000,
            action: {
              label: 'Undo',
              onClick: () =>
                updateItem.mutate(
                  { itemId: item.id, patch: backToPlace(item) },
                  { onError: (e) => toast(`Couldn't undo. ${errorText(e)}`) },
                ),
            },
          })
        },
        onError: (e) => {
          if (!isItemGone(e)) toast(`Couldn't move it. ${errorText(e)}`)
        },
      },
    )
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
    return (
      <ErrorState message={errorText(items.error)} onRetry={() => void items.refetch()} retrying={items.isFetching} />
    )
  }

  return (
    <>
      {planEditing && (
        <ListGroup>
          <ListRow
            asChild
            icon={SlidersHorizontal}
            title="Trip settings"
            meta="Name, places, dates, members and more"
            trailing={<ChevronRight className="size-5" aria-hidden />}
          >
            <Link to="/trips/$tripId/settings" params={{ tripId }} />
          </ListRow>
        </ListGroup>
      )}
      <DayChips chips={chips} active={shownDay} onJump={jump} className="-mb-1" />

      <div
        className="flex flex-col gap-5"
        onTouchStart={(e) => {
          const t = e.touches[0]
          swipe.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchEnd={(e) => {
          const from = swipe.current
          const t = e.changedTouches[0]
          swipe.current = null
          if (!from || !t) return
          const dx = t.clientX - from.x
          // A clear sideways swipe changes the day; anything mostly vertical is a scroll.
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(t.clientY - from.y) * 2) step(dx < 0 ? 1 : -1)
        }}
      >
        {layout.days
          .filter((d) => d.day === shownDay)
          .map((d) => {
            const detail = trip.days[d.day]
            const label = `Day ${d.number}`
            return (
              <PlanSection
                key={d.day}
                id={daySectionId(d.day)}
                heading={label}
                subheading={formatDayLabel(d.day)}
                title={detail?.title}
                isToday={d.day === today}
                continuing={d.continuing.filter(
                  (e): e is typeof e & { part: { n: number; of: number } } => e.part !== null,
                )}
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
                onSaveTitle={async (next) => {
                  // A note saved earlier is passed back unchanged: it is no longer shown or edited, but nothing erases it.
                  await setDay.mutateAsync({ day: d.day, details: { title: next, note: detail?.note ?? '' } })
                }}
                renderEditor={renderEditor}
                onDeleteItem={deleteItem}
                onMoveDay={setMoving}
                onEditingChange={setPlanEditing}
                onMove={moveItem}
                done={doneRule.done}
                contacts={contactsOfDay(d.day)}
                onOpenContact={contactEditor.openEdit}
                onAddContact={() => contactEditor.openNew({ kind: 'day', day: d.day })}
              />
            )
          })}

        {shownDay === null && (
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
            renderEditor={renderEditor}
            onDeleteItem={deleteItem}
            onMoveDay={setMoving}
            onEditingChange={setPlanEditing}
            onMove={moveItem}
          />
        )}
      </div>

      <MoveDaySheet
        item={moving}
        tripStart={trip.startDay}
        tripEnd={trip.endDay}
        onPick={moveToDay}
        onClose={() => setMoving(null)}
      />
      {itemFlows.element}
      {bookingFlows.element}
      {contactEditor.element}
    </>
  )
}
