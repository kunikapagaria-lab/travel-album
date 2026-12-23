import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarDays, GripVertical, MapPin, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import * as React from 'react'
import { ContactChip } from '@/components/contact-row'
import { DayTitleEditor } from '@/components/day-title-editor'
import { TimelineRow } from '@/components/timeline-row'
import { Button } from '@/components/ui/button'
import { typeConfig } from '@/lib/bookings'
import { bookingIcon } from '@/lib/icons'
import { categoryOf, formatCost, timedRows, type BookingPlanRow } from '@/lib/plan'
import { cn } from '@/lib/utils'
import { mapsHref } from '../../shared/place'
import type { ContactView } from '../../shared/schema/contact-api'
import type { ItemView } from '../../shared/schema/item-api'
import type { Category } from '../../shared/schema/trip'

type PlanSectionProps = {
  id: string
  /** "Day 3" or "Not scheduled". */
  heading: string
  /** "Sat 13 Dec" (a day) or a short line (Not scheduled). */
  subheading?: string
  title?: string
  isToday?: boolean
  continuing?: readonly { item: ItemView; part: { n: number; of: number } }[]
  timed?: readonly ItemView[]
  untimed: readonly ItemView[]
  /** Read only booking rows for this day (spec 0007, AC-11). */
  continuingBookings?: readonly BookingPlanRow[]
  timedBookings?: readonly BookingPlanRow[]
  untimedBookings?: readonly BookingPlanRow[]
  /** Opens a booking's details sheet. */
  onOpenBooking?: (row: BookingPlanRow) => void
  categories: readonly Category[]
  currency: string
  online: boolean
  emptyText: string
  onAdd: () => void
  /** Saves the day title typed in place, in the edit mode; absent for Not scheduled. */
  onSaveTitle?: (title: string) => Promise<void>
  /** The editor that opens inside an item's row, with the field to focus first. */
  renderEditor: (item: ItemView, close: () => void, focus: 'title' | 'place' | 'time') => React.ReactNode
  onDeleteItem: (item: ItemView) => void
  /** Opens the Move to another day sheet for an item. */
  onMoveDay: (item: ItemView) => void
  /** Told when edit mode (the pencil) turns on or off, so the page can show Trip settings while it is on. */
  onEditingChange?: (editing: boolean) => void
  /** A drag ended: the moved item and the day's untimed items in their new order (AC-6). */
  onMove: (itemId: string, order: ItemView[]) => void
  /** Whether an item is done, from the shared rule (spec 0010, AC-8). */
  done?: (item: ItemView) => boolean
  /** Contacts linked to this day, shown as chips under the header (spec 0009, AC-10). */
  contacts?: readonly ContactView[]
  onOpenContact?: (contact: ContactView) => void
  /** Adds a contact linked to this day; absent for Not scheduled. */
  onAddContact?: () => void
}

/** Drags only up and down, inside this list. */
const vertical: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/**
 * One day of the plan (spec 0006, AC-1, AC-2, AC-6, AC-7): a sticky header
 * with add and edit, then the day's entries. Untimed items can be dragged by
 * their handle within this day only; timed items follow their time.
 */
export function PlanSection(props: PlanSectionProps) {
  const {
    id,
    heading,
    subheading,
    title,
    isToday,
    continuing = [],
    timed = [],
    untimed,
    online,
    onAdd,
    onSaveTitle,
  } = props
  const { continuingBookings = [], timedBookings = [], untimedBookings = [], onOpenBooking } = props
  const headingId = `${id}-heading`
  // Edit mode (the pencil in the header): each item shows edit, drag and delete, and the day title can be changed.
  const [editing, setEditing] = React.useState(false)
  const { onEditingChange } = props
  React.useEffect(() => {
    onEditingChange?.(editing)
    // A different day opens its own section: edit mode starts off there.
    return () => onEditingChange?.(false)
  }, [editing, onEditingChange])
  // The item whose row is open for editing: one at a time.
  const [openRow, setOpenRow] = React.useState<{ id: string; focus: 'title' | 'place' | 'time' } | null>(null)
  const empty =
    continuing.length +
      timed.length +
      untimed.length +
      continuingBookings.length +
      timedBookings.length +
      untimedBookings.length ===
    0
  const timedMerged = timedRows({ timed, timedBookings })
  const bookingRow = (row: BookingPlanRow) => (
    <li key={`${row.booking.id}-${row.day}`} className="group/timeline">
      <BookingRow row={row} onOpen={onOpenBooking} />
    </li>
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const titleOf = (itemId: string | number) => untimed.find((x) => x.id === itemId)?.title ?? 'item'
  const positionOf = (itemId: string | number) => untimed.findIndex((x) => x.id === itemId) + 1
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${titleOf(active.id)}. Position ${positionOf(active.id)} of ${untimed.length}.`,
    onDragOver: ({ active, over }) =>
      over ? `${titleOf(active.id)} moved to position ${positionOf(over.id)} of ${untimed.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${titleOf(active.id)} dropped at position ${positionOf(over.id)} of ${untimed.length}.`
        : `${titleOf(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Moving ${titleOf(active.id)} was cancelled.`,
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = untimed.findIndex((x) => x.id === active.id)
    const to = untimed.findIndex((x) => x.id === over.id)
    if (from < 0 || to < 0) return
    props.onMove(String(active.id), arrayMove([...untimed], from, to))
  }

  return (
    <section id={id} aria-labelledby={headingId} className="flex scroll-mt-4 flex-col gap-3">
      <div className={'flex items-center gap-2'}>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={headingId} className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-body font-semibold">{heading}</span>
            {subheading && <span className="text-body-sm text-muted-foreground">{subheading}</span>}
            {isToday && <span className="text-label text-primary">Today</span>}
          </h2>
          {editing && onSaveTitle ? (
            <DayTitleEditor title={title ?? ''} label={heading} disabled={!online} onSave={onSaveTitle} />
          ) : (
            title && <p className="truncate text-body-sm font-medium">{title}</p>
          )}
        </div>
        {props.onAddContact && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Add a contact for ${heading}`}
            onClick={props.onAddContact}
            disabled={!online}
          >
            <UserPlus strokeWidth={1.5} aria-hidden />
          </Button>
        )}
        {editing ? (
          <Button
            variant="ghost"
            aria-label={`Close edit mode for ${heading}`}
            onClick={() => {
              setOpenRow(null)
              setEditing(false)
            }}
          >
            Done
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${heading}`}
            onClick={() => setEditing(true)}
            disabled={empty && !onSaveTitle}
          >
            <Pencil strokeWidth={1.5} aria-hidden />
          </Button>
        )}
        <Button variant="ghost" size="icon" aria-label={`Add to ${heading}`} onClick={onAdd} disabled={!online}>
          <Plus aria-hidden />
        </Button>
      </div>

      {props.contacts && props.contacts.length > 0 && (
        <ul aria-label={`Contacts for ${heading}`} className="-mt-1 flex flex-wrap gap-2">
          {props.contacts.map((c) => (
            <ContactChip key={c.id} contact={c} onOpen={() => props.onOpenContact?.(c)} />
          ))}
        </ul>
      )}

      <div>
        {empty ? (
          <p className="py-5 text-center text-body text-muted-foreground">{props.emptyText}</p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[vertical]}
            onDragEnd={onDragEnd}
            accessibility={{
              announcements,
              screenReaderInstructions: {
                draggable:
                  'To move an item, press Space or Enter. Use the up and down arrow keys to move it, Space or Enter to drop it, or Escape to cancel.',
              },
            }}
          >
            <ol className="flex flex-col divide-y divide-border">
              {continuing.map(({ item, part }) => (
                <li key={`${item.id}-${part.n}`} className="group/timeline">
                  <ItemRow
                    {...props}
                    editing={editing}
                    openRow={openRow}
                    setOpenRow={setOpenRow}
                    item={item}
                    timeLabel={
                      <>
                        <span aria-hidden>{`Day ${part.n}/${part.of}`}</span>
                        <span className="sr-only">{`Day ${part.n} of ${part.of}`}</span>
                      </>
                    }
                  />
                </li>
              ))}
              {continuingBookings.map(bookingRow)}
              {timedMerged.map((r) =>
                r.kind === 'item' ? (
                  <li key={r.item.id} className="group/timeline">
                    <ItemRow {...props} editing={editing} openRow={openRow} setOpenRow={setOpenRow} item={r.item} />
                  </li>
                ) : (
                  bookingRow(r.row)
                ),
              )}
              <SortableContext items={untimed.map((x) => x.id)} strategy={verticalListSortingStrategy}>
                {untimed.map((item) => (
                  <SortableItem
                    key={item.id}
                    {...props}
                    editing={editing}
                    openRow={openRow}
                    setOpenRow={setOpenRow}
                    item={item}
                  />
                ))}
              </SortableContext>
              {untimedBookings.map(bookingRow)}
            </ol>
          </DndContext>
        )}
      </div>
    </section>
  )
}

type RowProps = Pick<
  PlanSectionProps,
  'categories' | 'currency' | 'online' | 'renderEditor' | 'onDeleteItem' | 'onMoveDay' | 'done'
> & {
  item: ItemView
  /** Edit mode: show edit, drag and delete beside the item. */
  editing: boolean
  /** The item whose row is open for editing (and which field to focus), and how to open or close one. */
  openRow: { id: string; focus: 'title' | 'place' | 'time' } | null
  setOpenRow: (row: { id: string; focus: 'title' | 'place' | 'time' } | null) => void
  timeLabel?: React.ReactNode
  handle?: React.ReactNode
}

function SortableItem(props: RowProps) {
  const { item, online, editing, openRow } = props
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !online || !editing || openRow?.id === item.id,
  })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('group/timeline relative', isDragging && 'z-20 rounded-lg bg-popover shadow-float')}
    >
      <ItemRow
        {...props}
        handle={
          <Button
            ref={setActivatorNodeRef}
            variant="ghost"
            size="icon"
            aria-label={`Move ${item.title}`}
            disabled={!online}
            className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical strokeWidth={1.5} aria-hidden />
          </Button>
        }
      />
    </li>
  )
}

/** One item. Edit, drag and delete show beside it only in edit mode; the place still opens Maps. */
function ItemRow({
  item,
  timeLabel,
  handle,
  editing,
  openRow,
  setOpenRow,
  categories,
  currency,
  online,
  renderEditor,
  onDeleteItem,
  onMoveDay,
  done,
}: RowProps) {
  const category = categoryOf(categories, item.categoryId)
  const meta = [
    category?.name,
    item.estimatedCost && Number(item.estimatedCost) > 0 ? `about ${formatCost(item.estimatedCost, currency)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const href = item.place ? mapsHref(item.place) : null
  const open = openRow?.id === item.id
  // In edit mode the text and the place are click to edit: they open this row's editor on that field.
  const edit = editing && online && !open

  // The open row is the editor: its time, title and place are boxes in the same spots.
  if (open) return <>{renderEditor(item, () => setOpenRow(null), openRow.focus)}</>

  return (
    <>
      <TimelineRow
        startAt={timeLabel ? null : item.startAt}
        endAt={timeLabel ? null : item.endAt}
        timeLabel={timeLabel}
        onTimeClick={edit && item.startDay && !timeLabel ? () => setOpenRow({ id: item.id, focus: 'time' }) : undefined}
        done={done?.(item)}
        icon={category?.icon ?? ''}
        title={
          edit ? (
            <button
              type="button"
              onClick={() => setOpenRow({ id: item.id, focus: 'title' })}
              className="rounded-sm text-left break-words hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {item.title}
            </button>
          ) : (
            item.title
          )
        }
        place={
          item.place && href ? (
            edit ? (
              <button
                type="button"
                onClick={() => setOpenRow({ id: item.id, focus: 'place' })}
                className="-my-3 inline-flex max-w-full items-center gap-1.5 rounded-sm py-3 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <MapPin className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                <span className="truncate">{item.place.name}</span>
              </button>
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="-my-3 inline-flex max-w-full items-center gap-1.5 rounded-sm py-3 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <MapPin className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                <span className="truncate">{item.place.name}</span>
                <span className="sr-only"> (opens Maps)</span>
              </a>
            )
          ) : undefined
        }
        meta={meta || undefined}
        trailing={
          editing && !open ? (
            <div className="flex shrink-0 items-center">
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${item.title}`}
                disabled={!online}
                onClick={() => setOpenRow({ id: item.id, focus: 'title' })}
              >
                <Pencil strokeWidth={1.5} aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Move ${item.title} to another day`}
                disabled={!online}
                onClick={() => onMoveDay(item)}
              >
                <CalendarDays strokeWidth={1.5} aria-hidden />
              </Button>
              {handle}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${item.title}`}
                disabled={!online}
                className="text-destructive"
                onClick={() => onDeleteItem(item)}
              >
                <Trash2 strokeWidth={1.5} aria-hidden />
              </Button>
            </div>
          ) : undefined
        }
      />
    </>
  )
}

/** A booking on its day: read only, tap the title for its details (spec 0007, AC-11). */
function BookingRow({ row, onOpen }: { row: BookingPlanRow; onOpen?: (row: BookingPlanRow) => void }) {
  const { booking: b, part } = row
  const meta = [typeConfig(b.type).label, b.reference ? `Ref ${b.reference}` : null].filter(Boolean).join(' · ')
  return (
    <TimelineRow
      startAt={row.at}
      timeLabel={
        part ? (
          <>
            <span aria-hidden>{`Day ${part.n}/${part.of}`}</span>
            <span className="sr-only">{`Day ${part.n} of ${part.of}`}</span>
          </>
        ) : row.allDay ? (
          'All day'
        ) : undefined
      }
      icon=""
      iconComponent={bookingIcon(b.type)}
      title={
        onOpen ? (
          <button
            type="button"
            onClick={() => onOpen(row)}
            className="-my-2 rounded-sm py-2 text-left break-words hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {row.title}
          </button>
        ) : (
          row.title
        )
      }
      meta={meta}
    />
  )
}
