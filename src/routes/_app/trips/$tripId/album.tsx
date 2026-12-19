import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Download, Plus } from 'lucide-react'
import * as React from 'react'
import {
  AddStatus,
  AttachSheet,
  CaptionSheet,
  MoveSheet,
  PhotoGrid,
  SyncFooter,
  useAddPhotos,
} from '@/components/album-parts'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ExportSheet } from '@/components/export-parts'
import { PhotoViewer, type ViewerMeta } from '@/components/photo-viewer'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import {
  attachPhoto,
  deletePhotos,
  DeviceStorageError,
  movePhotos,
  refreshAlbum,
  setAlbumCover,
  sharePhoto,
  updatePhoto,
  useAlbum,
  useTripPhotos,
  type AlbumPhoto,
} from '@/lib/album'
import { attachChoices, dayHeading, groupSections, jpgName, type LinkOption, viewOrder } from '@/lib/album-rules'
import { DEVICE_SAVE_FAILED } from '@/lib/device-db'
import { usePhotoSpace } from '@/lib/photo-space'
import { DELETE_BODY, FULL_TEXT } from '@/lib/photo-sync-rules'
import { requestAlbumRefresh } from '@/lib/photo-sync'
import { bookingsQuery } from '@/lib/bookings'
import { itemsQuery } from '@/lib/items'
import { formatDayLabel } from '../../../../../shared/time'
import { cn } from '@/lib/utils'
import { useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/album')({
  validateSearch: (search: Record<string, unknown>): { photo?: string } => ({
    photo: typeof search.photo === 'string' && search.photo ? search.photo : undefined,
  }),
  component: AlbumTab,
})

const NO_SELECTION: ReadonlySet<string> = new Set()

const say = (e: unknown) => toast(e instanceof DeviceStorageError ? e.message : DEVICE_SAVE_FAILED)

/**
 * Album (spec 0016): your photos of this trip. They are saved on this device
 * first and backed up to your account in the background (spec 0022), so the
 * screen reads only the phone's own database and works with no signal
 * (spec 0016, AC-27). Tapping a photo opens the viewer at `?photo=` so Back
 * closes it.
 */
function AlbumTab() {
  const { tripId } = Route.useParams()
  const { photo: openId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { user } = Route.useRouteContext()
  const trip = useTripView(tripId)
  const facts = React.useMemo(
    () => ({ id: trip.id, name: trip.name, startDay: trip.startDay, endDay: trip.endDay }),
    [trip.id, trip.name, trip.startDay, trip.endDay],
  )

  const photosState = useTripPhotos(user.id, tripId)
  const photos = photosState.data
  const albumState = useAlbum(user.id, tripId)
  const items = useQuery(itemsQuery(tripId))
  const bookings = useQuery(bookingsQuery(tripId))

  const add = useAddPhotos(user.id, photosState.failed ? null : facts)
  const space = usePhotoSpace(user.id)

  // Opening the album asks for a refresh from your other devices (spec 0022, AC-8).
  React.useEffect(() => {
    requestAlbumRefresh()
  }, [])

  const [moveIds, setMoveIds] = React.useState<string[] | null>(null)
  const [attachId, setAttachId] = React.useState<string | null>(null)
  const [captionId, setCaptionId] = React.useState<string | null>(null)
  const [deleteIds, setDeleteIds] = React.useState<string[] | null>(null)
  const [exportOpen, setExportOpen] = React.useState(false)

  // Keep the saved trip name and days fresh while an album exists (AC-25).
  React.useEffect(() => {
    void refreshAlbum(user.id, facts)
  }, [user.id, facts])

  const sections = React.useMemo(
    () => groupSections(photos, trip.startDay, trip.endDay),
    [photos, trip.startDay, trip.endDay],
  )
  // Every photo of the trip in one grid, in day order (no day sections or chips).
  const ordered = React.useMemo(() => viewOrder(sections), [sections])
  const total = ordered.length
  const byId = React.useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos])
  const dayNumber = React.useMemo(() => new Map(sections.days.map((s) => [s.day, s.number])), [sections.days])
  const allDays = React.useMemo(() => groupSections([], trip.startDay, trip.endDay).days, [trip.startDay, trip.endDay])

  const options = React.useMemo<LinkOption[]>(
    () => [
      ...(items.data ?? []).map((i) => ({
        kind: 'item' as const,
        id: i.id,
        title: i.title,
        startDay: i.startDay,
        endDay: i.endDay,
      })),
      ...(bookings.data ?? []).map((b) => ({
        kind: 'booking' as const,
        id: b.id,
        title: b.title,
        startDay: b.startDay,
        endDay: b.endDay,
      })),
    ],
    [items.data, bookings.data],
  )
  const titles = React.useMemo(() => new Map(options.map((o) => [o.id, o.title])), [options])
  const exportFacts = React.useMemo(
    () => ({
      tripName: trip.name,
      startDay: trip.startDay,
      endDay: trip.endDay,
      coverPhotoId: albumState.data?.coverPhotoId ?? null,
    }),
    [trip.name, trip.startDay, trip.endDay, albumState.data?.coverPhotoId],
  )
  const linksLoaded = items.data !== undefined && bookings.data !== undefined

  const dayName = React.useCallback(
    (day: string | null) => {
      const n = day ? (dayNumber.get(day) ?? allDays.find((d) => d.day === day)?.number) : undefined
      return day && n ? dayHeading(n, day) : null
    },
    [dayNumber, allDays],
  )

  // The viewer opens on `?photo=`; a photo that is not shown closes it.
  const viewing = openId ? byId.get(openId) : undefined
  const shown = openId ? ordered.some((p) => p.id === openId) : false
  React.useEffect(() => {
    if (openId && photosState.ready && !shown) void navigate({ search: {}, replace: true })
  }, [openId, photosState.ready, shown, navigate])

  const metaOf = (p: AlbumPhoto): ViewerMeta => {
    const named = dayName(p.day)
    const dayText = named ?? (p.day ? `Not on a trip day (${formatDayLabel(p.day)})` : 'Not on a trip day')
    const linkId = p.itemId ?? p.bookingId
    const link = linkId ? options.find((o) => o.id === linkId) : undefined
    return {
      dayText,
      linkText: linkId ? (link?.title ?? (linksLoaded ? 'An item that was removed' : null)) : null,
      isCover: albumState.data?.coverPhotoId === p.id,
    }
  }

  const run = async (action: () => Promise<unknown>, done?: string) => {
    try {
      await action()
      if (done) toast(done)
    } catch (e) {
      say(e)
    }
  }

  const openViewer = (p: AlbumPhoto) => void navigate({ search: { photo: p.id } })
  const moveTo = (ids: string[], day: string | null) => {
    setMoveIds(null)
    void run(
      () => movePhotos(user.id, tripId, ids, day, options),
      ids.length > 1 ? `Moved ${ids.length} photos` : 'Moved',
    )
  }
  const removeIds = (ids: string[]) => {
    setDeleteIds(null)
    void run(
      () => deletePhotos(user.id, tripId, ids),
      ids.length > 1 ? `Deleted ${ids.length} photos` : 'Photo deleted',
    )
    if (viewing && ids.includes(viewing.id)) {
      const at = ordered.findIndex((p) => p.id === viewing.id)
      const next =
        ordered.slice(at + 1).find((p) => !ids.includes(p.id)) ??
        ordered
          .slice(0, at)
          .reverse()
          .find((p) => !ids.includes(p.id))
      void navigate({ search: next ? { photo: next.id } : {}, replace: true })
    }
  }

  const attachTarget = attachId ? byId.get(attachId) : undefined
  const captionTarget = captionId ? byId.get(captionId) : undefined
  const dayChoices = allDays.map((d) => ({ day: d.day, label: dayHeading(d.number, d.day) }))

  // The phone answers in a moment: show nothing rather than a placeholder that flashes.
  if (!photosState.ready && !photosState.failed) return <div role="status" aria-label="Loading the album" />

  const empty = photos.length === 0

  return (
    <>
      <h2 className="sr-only">Album</h2>

      {photosState.failed && (
        <p role="alert" className="rounded-xl bg-card px-4 py-3 text-body shadow-card">
          This browser can't keep photos on this device
        </p>
      )}

      {add.input}
      <AddStatus progress={add.progress} onStop={add.stop} result={add.result} onDismiss={add.dismiss} />

      {/* Just the photos, all in one grid. */}
      {!empty && (
        <PhotoGrid
          photos={ordered}
          dayName={null}
          offset={0}
          total={total}
          selecting={false}
          selected={NO_SELECTION}
          reordering={false}
          onOpen={openViewer}
          onToggle={() => undefined}
          onSelectStart={() => undefined}
          onReorder={() => undefined}
        />
      )}

      <SyncFooter space={space} />

      {!empty && (
        <Button
          variant="ghost"
          size="md"
          disabled={add.busy || photosState.failed}
          onClick={() => setExportOpen(true)}
          className="self-center text-muted-foreground"
        >
          <Download aria-hidden />
          Save album to a file
        </Button>
      )}

      {empty && (
        <div role="status" className="mx-auto mt-16 flex max-w-xs flex-col items-center gap-1 text-center">
          <p className="text-body font-medium">No photos yet</p>
          <p className="text-body-sm text-muted-foreground text-pretty">
            Tap + to add your photos of this trip. They are saved on this device and backed up to your account.
          </p>
        </div>
      )}

      {/* The only control: a round + to add more photos. */}
      <Button
        size="icon"
        variant="ghost"
        aria-label="Add photos"
        disabled={add.busy || photosState.failed || space.full}
        title={space.full ? FULL_TEXT : undefined}
        onClick={() => add.open({ day: null })}
        className={cn(
          'fixed right-gutter bottom-[calc(var(--pill-nav-height)+var(--pill-nav-gap)*2+env(safe-area-inset-bottom))] z-30 size-14 border border-on-cover/25 bg-scrim/75 text-on-cover shadow-float hover:bg-scrim/90',
          'lg:bottom-8',
          empty && 'static mx-auto mt-4 lg:bottom-auto',
        )}
      >
        <Plus className="size-6" aria-hidden />
      </Button>

      {viewing && shown && (
        <PhotoViewer
          photos={ordered}
          currentId={viewing.id}
          metaOf={metaOf}
          onChangeId={(id) => void navigate({ search: { photo: id }, replace: true })}
          onClose={() => void navigate({ search: {} })}
          onFavorite={(p) => void run(() => updatePhoto(p.id, { favorite: !p.favorite }))}
          onCaption={(p) => setCaptionId(p.id)}
          onMove={(p) => setMoveIds([p.id])}
          onAttach={(p) => setAttachId(p.id)}
          onCover={(p, make) =>
            void run(
              () => setAlbumCover(user.id, facts, make ? p.id : null),
              make ? 'Album cover set' : 'Album cover removed',
            )
          }
          onShare={(p) =>
            void run(async () => {
              const r = await sharePhoto(p, jpgName(p.fileName))
              if (r === 'saved') toast('Saved a copy')
              if (r === 'missing') toast('That photo is no longer on this device')
            })
          }
          onDelete={(p) => setDeleteIds([p.id])}
        />
      )}

      <ExportSheet
        open={exportOpen}
        onOpenChange={setExportOpen}
        userId={user.id}
        tripId={tripId}
        album={exportFacts}
        titles={titles}
      />

      <MoveSheet
        open={moveIds !== null}
        onOpenChange={(o) => !o && setMoveIds(null)}
        days={dayChoices}
        current={moveIds?.length === 1 ? (byId.get(moveIds[0]!)?.day ?? null) : undefined}
        count={moveIds?.length ?? 0}
        onPick={(day) => moveIds && moveTo(moveIds, day)}
      />

      <AttachSheet
        open={attachTarget !== undefined}
        onOpenChange={(o) => !o && setAttachId(null)}
        choices={attachChoices(options, attachTarget?.day ?? null)}
        currentId={attachTarget?.itemId ?? attachTarget?.bookingId ?? null}
        onPick={(opt) => {
          if (!attachTarget) return
          setAttachId(null)
          void run(() =>
            attachPhoto(attachTarget.id, {
              itemId: opt?.kind === 'item' ? opt.id : null,
              bookingId: opt?.kind === 'booking' ? opt.id : null,
            }),
          )
        }}
      />

      <CaptionSheet
        open={captionTarget !== undefined}
        onOpenChange={(o) => !o && setCaptionId(null)}
        initial={captionTarget?.caption ?? ''}
        onSave={(text) => {
          if (!captionTarget) return
          setCaptionId(null)
          void run(() => updatePhoto(captionTarget.id, { caption: text }))
        }}
      />

      <ConfirmDialog
        open={deleteIds !== null}
        onOpenChange={(o) => !o && setDeleteIds(null)}
        title={deleteIds && deleteIds.length > 1 ? `Delete ${deleteIds.length} photos?` : 'Delete this photo?'}
        body={DELETE_BODY}
        confirmLabel="Delete"
        destructive
        onConfirm={() => deleteIds && removeIds(deleteIds)}
      />
    </>
  )
}
