import { DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Link } from '@tanstack/react-router'
import { Check, ChevronRight, Heart, MessageSquareText, Plus } from 'lucide-react'
import * as React from 'react'
import { ListGroup, ListRow } from '@/components/list-row'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { SectionHeader } from '@/components/section-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/sonner'
import { type AddContext, addPhotos, type AlbumPhoto, type TripFacts, useBlobUrl, useTripPhotos } from '@/lib/album'
import {
  type BatchResult,
  checkPick,
  comparePhotos,
  dayHeading,
  type LinkOption,
  MAX_CAPTION,
  needsDetails,
  type StorageFacts,
  storageLine,
  summaryText,
} from '@/lib/album-rules'
import { DEVICE_SAVE_FAILED, useUserId } from '@/lib/device-db'
import type { PhotoSpace } from '@/lib/photo-space'
import { FULL_TEXT, STUCK_TEXT, usageWarning, WARNING_HINT, waitingText } from '@/lib/photo-sync-rules'
import { cn } from '@/lib/utils'

/**
 * The pieces of the trip album (spec 0016): thumbnails that only hold an image
 * link while near the screen (AC-28), a day section with hand ordering, the
 * add flow with its progress and summary, and the small sheets.
 */

/** A photo's label for screen readers (AC-29). */
export function photoLabel(p: AlbumPhoto, index: number, total: number, dayName: string | null): string {
  const parts = [`Photo ${index + 1} of ${total}`]
  if (dayName) parts[0] += ` on ${dayName}`
  if (p.favorite) parts.push('favorite')
  if (p.caption) parts.push(`caption: ${p.caption}`)
  return parts.join(', ')
}

type ThumbProps = {
  photo: AlbumPhoto
  label: string
  selecting: boolean
  selected: boolean
  onPress: () => void
  onLongPress: () => void
  /** Props from the sorter while reordering. */
  sortProps?: React.HTMLAttributes<HTMLButtonElement>
  rootRef?: (el: HTMLElement | null) => void
  style?: React.CSSProperties
  dragging?: boolean
  /** Near the top of the grid: draw the picture at once, without waiting to be seen. */
  eager?: boolean
}

/** One square thumbnail. Its image link exists only while the tile is within 600px of the screen. */
export function Thumb({
  photo,
  label,
  selecting,
  selected,
  onPress,
  onLongPress,
  sortProps,
  rootRef,
  style,
  dragging,
  eager = false,
}: ThumbProps) {
  const ref = React.useRef<HTMLButtonElement | null>(null)
  const [near, setNear] = React.useState(eager)
  const url = useBlobUrl(photo.thumb, near)
  const timer = React.useRef<number | undefined>(undefined)
  const fired = React.useRef(false)

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setNear(entry?.isIntersecting ?? false), {
      rootMargin: '600px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const setRefs = (el: HTMLButtonElement | null) => {
    ref.current = el
    rootRef?.(el)
  }

  return (
    <button
      type="button"
      ref={setRefs}
      aria-label={label}
      aria-pressed={selecting ? selected : undefined}
      style={{ ...style, aspectRatio: '1 / 1' }}
      onPointerDown={() => {
        fired.current = false
        window.clearTimeout(timer.current)
        if (!selecting && !sortProps) {
          timer.current = window.setTimeout(() => {
            fired.current = true
            onLongPress()
          }, 450)
        }
      }}
      onPointerUp={() => window.clearTimeout(timer.current)}
      onPointerLeave={() => window.clearTimeout(timer.current)}
      onPointerCancel={() => window.clearTimeout(timer.current)}
      onClick={() => {
        if (fired.current) return
        onPress()
      }}
      onContextMenu={(e) => e.preventDefault()}
      {...sortProps}
      className={cn(
        'press relative block min-h-11 min-w-11 overflow-hidden rounded-md bg-muted select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        sortProps && 'touch-none',
        dragging && 'z-10 shadow-float',
      )}
    >
      {url && (
        <img src={url} alt="" draggable={false} className="size-full animate-in object-cover duration-300 fade-in-0" />
      )}
      {photo.favorite && (
        <span className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-scrim/60 text-on-cover">
          <Heart className="size-3.5 fill-current" aria-hidden />
        </span>
      )}
      {photo.caption && !selecting && (
        <span className="absolute bottom-1 left-1 flex size-6 items-center justify-center rounded-full bg-scrim/60 text-on-cover">
          <MessageSquareText className="size-3.5" aria-hidden />
        </span>
      )}
      {selecting && (
        <span
          className={cn(
            'absolute top-1 left-1 flex size-6 items-center justify-center rounded-full border-2 border-on-cover',
            selected ? 'bg-primary text-primary-foreground' : 'bg-scrim/40',
          )}
          aria-hidden
        >
          {selected && <Check className="size-4" />}
        </span>
      )}
      {selected && <span className="absolute inset-0 rounded-md ring-4 ring-primary ring-inset" aria-hidden />}
    </button>
  )
}

function SortableThumb(props: Omit<ThumbProps, 'sortProps' | 'rootRef' | 'style' | 'dragging'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.photo.id })
  return (
    <Thumb
      {...props}
      rootRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      dragging={isDragging}
      sortProps={{ ...attributes, ...listeners } as React.HTMLAttributes<HTMLButtonElement>}
    />
  )
}

/** About as many thumbnails as fill a phone screen. */
const FIRST_SCREEN = 18

const GRID = 'grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6'

type GridProps = {
  photos: AlbumPhoto[]
  dayName: string | null
  /** Position of this section's first photo among all shown photos, for the "Photo 3 of 12" labels. */
  offset: number
  total: number
  selecting: boolean
  selected: ReadonlySet<string>
  reordering: boolean
  onOpen: (p: AlbumPhoto) => void
  onToggle: (p: AlbumPhoto) => void
  onSelectStart: (p: AlbumPhoto) => void
  onReorder: (id: string, toIndex: number) => void
}

/** A grid of thumbnails; drag to reorder when `reordering` (AC-17). */
export function PhotoGrid({
  photos,
  dayName,
  offset,
  total,
  selecting,
  selected,
  reordering,
  onOpen,
  onToggle,
  onSelectStart,
  onReorder,
}: GridProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = photos.findIndex((p) => p.id === active.id)
    const to = photos.findIndex((p) => p.id === over.id)
    if (from < 0 || to < 0) return
    arrayMove(photos, from, to)
    onReorder(String(active.id), to)
  }
  const tile = (p: AlbumPhoto, i: number, Tag: typeof Thumb | typeof SortableThumb) => (
    <Tag
      key={p.id}
      photo={p}
      eager={offset + i < FIRST_SCREEN}
      label={photoLabel(p, offset + i, total, dayName)}
      selecting={selecting}
      selected={selected.has(p.id)}
      onPress={() => (selecting ? onToggle(p) : onOpen(p))}
      onLongPress={() => onSelectStart(p)}
    />
  )
  if (!reordering) return <div className={GRID}>{photos.map((p, i) => tile(p, i, Thumb))}</div>
  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy}>
        <div className={GRID}>{photos.map((p, i) => tile(p, i, SortableThumb))}</div>
      </SortableContext>
    </DndContext>
  )
}

type SectionProps = Omit<GridProps, 'photos' | 'dayName' | 'onReorder' | 'reordering'> & {
  id: string
  title: string
  /** Day shown in the label of each photo, e.g. "Day 2". */
  dayName: string | null
  photos: AlbumPhoto[]
  /** A day's "+" button; omitted for "Not on a trip day". */
  onAdd?: () => void
  adding: boolean
  canReorder: boolean
  reordering: boolean
  onReorderToggle: () => void
  onReorder: (id: string, toIndex: number) => void
  /** In select mode: add every photo of this section to the selection (AC-21). */
  onSelectAll?: () => void
}

/** One section of the album: a heading with its count and "+", then the grid (AC-3, AC-4). */
export function AlbumSection({
  id,
  title,
  dayName,
  photos,
  onAdd,
  adding,
  canReorder,
  reordering,
  onReorderToggle,
  onReorder,
  onSelectAll,
  ...grid
}: SectionProps) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <SectionHeader
        id={id}
        title={`${title} · ${photos.length}`}
        action={
          <span className="flex items-center gap-1">
            {onSelectAll && photos.length > 0 && (
              <Button variant="ghost" onClick={onSelectAll} className="px-3">
                Select all
              </Button>
            )}
            {canReorder && photos.length > 1 && (
              <Button variant="ghost" size="md" aria-pressed={reordering} onClick={onReorderToggle} className="px-3">
                {reordering ? 'Done' : 'Reorder'}
              </Button>
            )}
            {onAdd && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Add photos to ${title}`}
                disabled={adding}
                onClick={onAdd}
              >
                <Plus aria-hidden />
              </Button>
            )}
          </span>
        }
      />
      {photos.length === 0 ? (
        <p className="rounded-md bg-muted/60 px-4 py-3 text-body-sm text-muted-foreground">No photos yet</p>
      ) : (
        <PhotoGrid photos={photos} dayName={dayName} reordering={reordering} onReorder={onReorder} {...grid} />
      )}
    </section>
  )
}

export function sectionTitle(number: number, day: string): string {
  return dayHeading(number, day)
}

/** The add flow: a hidden picker, a progress bar with Stop, and the summary (AC-7, AC-10, AC-11). */
export function useAddPhotos(userId: string, trip: TripFacts | null) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const contextRef = React.useRef<AddContext>({ day: null })
  const abortRef = React.useRef<AbortController | null>(null)
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = React.useState<BatchResult | null>(null)

  const open = (context: AddContext) => {
    if (progress || !trip) return
    contextRef.current = context
    inputRef.current?.click()
  }

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    // Clear it, so picking the same photos again still fires.
    e.target.value = ''
    if (!files.length || !trip) return
    const check = checkPick(files.length)
    if (!check.ok) return void toast(check.message)
    const abort = new AbortController()
    abortRef.current = abort
    setResult(null)
    setProgress({ done: 0, total: files.length })
    try {
      const r = await addPhotos({
        files,
        userId,
        trip,
        context: contextRef.current,
        signal: abort.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      if (needsDetails(r)) setResult(r)
      else if (r.added > 0) toast(`Added ${r.added} ${r.added === 1 ? 'photo' : 'photos'}`)
    } catch {
      toast(DEVICE_SAVE_FAILED)
    } finally {
      setProgress(null)
      abortRef.current = null
    }
  }

  const input = <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onChange(e)} />
  return {
    open,
    input,
    progress,
    stop: () => abortRef.current?.abort(),
    result,
    dismiss: () => setResult(null),
    busy: progress !== null,
  }
}

type AddStatusProps = {
  progress: { done: number; total: number } | null
  onStop: () => void
  result: BatchResult | null
  onDismiss: () => void
}

/** The progress bar while adding, or the summary that stays until dismissed. */
export function AddStatus({ progress, onStop, result, onDismiss }: AddStatusProps) {
  const [showNames, setShowNames] = React.useState(false)
  if (progress) {
    return (
      <div
        className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card"
        role="group"
        aria-label="Adding photos"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-body font-medium" aria-live="polite">
            Adding {Math.min(progress.done + 1, progress.total)} of {progress.total}
          </p>
          <div
            role="progressbar"
            aria-label="Adding photos"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-(--duration-base)"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        </div>
        <Button type="button" variant="outline" onClick={onStop}>
          Stop
        </Button>
      </div>
    )
  }
  if (!result) return null
  const skipped = result.unreadable
  return (
    <div role="status" className="flex flex-col gap-2 rounded-xl bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <p className="text-body font-medium">{summaryText(result)}</p>
        <Button type="button" variant="ghost" size="md" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
      {skipped.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={showNames}
            onClick={() => setShowNames((v) => !v)}
            className="press min-h-11 self-start text-body font-medium text-primary underline-offset-4 hover:underline"
          >
            {showNames ? 'Hide' : 'Show'} the files that couldn't be read
          </button>
          {showNames && (
            <ul className="flex flex-col gap-1 text-body-sm text-muted-foreground">
              {skipped.map((s, i) => (
                <li key={`${s.name}-${i}`} className="break-all">
                  {s.name}: {s.reason}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

/** "124 photos on this device, 86 MB of about 4 GB used" plus whether the browser will keep them (AC-13). */
export function StorageNote({
  facts,
  exported,
}: {
  facts: StorageFacts
  /** "Never exported" or "Last exported 3 Dec" (spec 0017, AC-16). */ exported?: string
}) {
  const { size, protection } = storageLine(facts)
  return (
    <p className="px-1 text-body-sm text-muted-foreground">
      {size}.{protection && <> {protection}.</>}
      {exported && <> {exported}.</>}
    </p>
  )
}

type DayOption = { day: string; label: string }

/** Pick a day, or "Not on a trip day" (AC-16). */
export function MoveSheet({
  open,
  onOpenChange,
  days,
  current,
  count,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  days: DayOption[]
  current: string | null | undefined
  count: number
  onPick: (day: string | null) => void
}) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={count > 1 ? `Move ${count} photos` : 'Move to another day'}
      description="The photos go to the end of the day you pick."
    >
      <ListGroup>
        {days.map((d) => (
          <ListRow
            key={d.day}
            asChild
            title={d.label}
            trailing={current === d.day ? <Check className="size-5" aria-label="Current day" /> : undefined}
          >
            <button type="button" onClick={() => onPick(d.day)} />
          </ListRow>
        ))}
        <ListRow
          asChild
          title="Not on a trip day"
          trailing={current === null ? <Check className="size-5" aria-label="Current day" /> : undefined}
        >
          <button type="button" onClick={() => onPick(null)} />
        </ListRow>
      </ListGroup>
    </ResponsiveSheet>
  )
}

/** Pick the item or booking a photo belongs to, or detach (AC-16). */
export function AttachSheet({
  open,
  onOpenChange,
  choices,
  currentId,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  choices: LinkOption[]
  currentId: string | null
  onPick: (option: LinkOption | null) => void
}) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Attach to"
      description="Items and bookings on this photo's day."
    >
      {choices.length === 0 ? (
        <p className="py-6 text-center text-body text-muted-foreground">Nothing on this day to attach to.</p>
      ) : (
        <ListGroup>
          {choices.map((c) => (
            <ListRow
              key={`${c.kind}-${c.id}`}
              asChild
              title={c.title}
              meta={c.kind === 'booking' ? 'Booking' : 'Itinerary item'}
              trailing={currentId === c.id ? <Check className="size-5" aria-label="Attached" /> : undefined}
            >
              <button type="button" onClick={() => onPick(c)} />
            </ListRow>
          ))}
        </ListGroup>
      )}
      {currentId && (
        <Button variant="outline" className="mt-3 w-full" onClick={() => onPick(null)}>
          Detach
        </Button>
      )}
    </ResponsiveSheet>
  )
}

/** Edit a caption (AC-15): trimmed, up to 500 characters, may be empty. */
export function CaptionSheet({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: string
  onSave: (caption: string) => void
}) {
  const [text, setText] = React.useState(initial)
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setText(initial)
  }
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Caption"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => onSave(text)}>Save</Button>
        </>
      }
    >
      <Field label="Caption" hint={`${text.length} of ${MAX_CAPTION}`}>
        <Textarea value={text} maxLength={MAX_CAPTION} onChange={(e) => setText(e.target.value)} />
      </Field>
    </ResponsiveSheet>
  )
}

/**
 * The Photos row in an item's or booking's details (AC-21): up to 4 thumbnails
 * of the photos attached to it, "See all N", and "Add photos".
 */
export function PhotosRow({
  tripId,
  photos,
  adding,
  onAdd,
  onNavigate,
}: {
  tripId: string
  photos: AlbumPhoto[]
  adding: boolean
  onAdd: () => void
  onNavigate?: () => void
}) {
  const shown = photos.slice(0, 4)
  return (
    <section aria-label="Photos" className="flex flex-col gap-2">
      <SectionHeader
        title={`Photos · ${photos.length}`}
        action={
          <Button type="button" variant="ghost" disabled={adding} onClick={onAdd}>
            <Plus aria-hidden />
            Add photos
          </Button>
        }
      />
      {photos.length > 0 && (
        <div className="flex items-center gap-2">
          {shown.map((p, i) => (
            <Link
              key={p.id}
              to="/trips/$tripId/album"
              params={{ tripId }}
              search={{ photo: p.id }}
              aria-label={`Open photo ${i + 1} of ${photos.length}`}
              onClick={onNavigate}
              className="block size-16 shrink-0 overflow-hidden rounded-md bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <StaticThumb blob={p.thumb} />
            </Link>
          ))}
          {photos.length > shown.length && (
            <Link
              to="/trips/$tripId/album"
              params={{ tripId }}
              search={{ photo: photos[0]!.id }}
              onClick={onNavigate}
              className="press flex min-h-11 items-center gap-1 px-2 text-body font-medium text-primary"
            >
              See all {photos.length}
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      )}
    </section>
  )
}

function StaticThumb({ blob }: { blob: Blob }) {
  const url = useBlobUrl(blob)
  return url ? <img src={url} alt="" draggable={false} className="size-full object-cover" /> : null
}

/**
 * The Photos row inside an item's or booking's details (AC-21): the photos
 * attached to it, with "Add photos", which files them under the item's first
 * day and attaches them. Reads the album and adds to it by itself, so the
 * sheets only say which item or booking they are.
 */
export function AttachedPhotos({
  trip,
  link,
  day,
  onNavigate,
}: {
  trip: { id: string; name: string; startDay: string; endDay: string }
  link: { itemId: string } | { bookingId: string }
  day: string | null
  onNavigate?: () => void
}) {
  const userId = useUserId()
  const facts = React.useMemo(
    () => ({ id: trip.id, name: trip.name, startDay: trip.startDay, endDay: trip.endDay }),
    [trip.id, trip.name, trip.startDay, trip.endDay],
  )
  const state = useTripPhotos(userId, trip.id)
  const add = useAddPhotos(userId ?? '', userId && !state.failed ? facts : null)
  const attached = state.data
    .filter((p) => ('itemId' in link ? p.itemId === link.itemId : p.bookingId === link.bookingId))
    .sort(comparePhotos)
  if (!userId || state.failed) return null
  return (
    <>
      <PhotosRow
        tripId={trip.id}
        photos={attached}
        adding={add.busy}
        onAdd={() =>
          add.open({
            day,
            itemId: 'itemId' in link ? link.itemId : null,
            bookingId: 'bookingId' in link ? link.bookingId : null,
          })
        }
        onNavigate={onNavigate}
      />
      {add.input}
      <AddStatus progress={add.progress} onStop={add.stop} result={add.result} onDismiss={add.dismiss} />
    </>
  )
}

/** The line under the grid: the plain "N waiting to upload", the 80% warning, or the full notice (spec 0022, AC-3, AC-12, AC-13). */
export function SyncFooter({ space }: { space: PhotoSpace }) {
  const warning = usageWarning(space.usage)
  if (!warning && !space.waiting && !space.full) return null
  return (
    <div className="flex flex-col gap-1 px-1 text-body-sm text-muted-foreground">
      {space.full ? (
        <p role="alert" className="font-medium text-foreground">
          {FULL_TEXT}
        </p>
      ) : (
        warning && (
          <>
            <p className="font-medium text-foreground">{warning}</p>
            <p>{WARNING_HINT}</p>
          </>
        )
      )}
      {space.waiting > 0 && (
        <p role="status" aria-live="polite">
          {waitingText(space.waiting)}
        </p>
      )}
      {space.stuck > 0 && navigator.onLine && <p className="text-foreground">{STUCK_TEXT}</p>}
    </div>
  )
}
