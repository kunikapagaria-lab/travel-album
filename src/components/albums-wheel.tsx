import { Link, useNavigate } from '@tanstack/react-router'
import { X } from 'lucide-react'
import * as React from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { TripSearchButton } from '@/components/trip-search'
import { TripWheel } from '@/components/trip-wheel'
import { TripsDock } from '@/components/trips-dock'
import { type Album, deleteAlbum, DeviceStorageError } from '@/lib/album'
import { DEVICE_SAVE_FAILED } from '@/lib/device-db'
import { useForceDarkChrome } from '@/lib/theme'

/**
 * Albums, full screen (spec 0018, spec 0016 AC-23 to AC-25): a half circle
 * wheel that holds only your own trips. The chosen name is big in the middle;
 * tapping it opens that trip's Album. No photos on this screen. A trip that is
 * gone cannot be opened, so it offers to delete its album instead. Reads the
 * device only.
 */
export function AlbumsWheel({
  albums,
  userId,
  goneIds,
}: {
  albums: readonly Album[]
  userId: string
  goneIds: ReadonlySet<string>
}) {
  useForceDarkChrome()
  const navigate = useNavigate()
  const [pickedId, setPickedId] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState(false)
  const chosen = albums.find((a) => a.tripId === pickedId) ?? albums[0]!
  const gone = goneIds.has(chosen.tripId)
  const wheelTrips = React.useMemo(() => albums.map((a) => ({ id: a.tripId, name: a.tripName })), [albums])
  const withAlbum = React.useMemo(() => new Set(albums.map((a) => a.tripId)), [albums])

  return (
    <main
      id="main"
      className="dark flex h-dvh flex-col overflow-hidden bg-[radial-gradient(120%_70%_at_20%_0%,oklch(0.3_0.02_250),oklch(0.17_0.01_255))] px-gutter pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(var(--pill-nav-height)+var(--pill-nav-gap)*2+env(safe-area-inset-bottom))] text-on-cover"
    >
      <header className="-mx-1.5 flex min-h-11 shrink-0 items-center gap-3">
        <Link
          to="/trips"
          aria-label="Close, back to your trips"
          className="press grid size-11 place-items-center rounded-full border border-on-cover/25 bg-scrim/65 text-on-cover hover:bg-scrim/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X aria-hidden strokeWidth={1.5} />
        </Link>
        <p className="flex-1 text-body-sm text-on-cover/70">Select a trip</p>
        <TripSearchButton glass trips={withAlbum} onPick={setPickedId} />
      </header>

      <h1 className="shrink-0 pt-4 pb-2 text-[clamp(2.25rem,9vw,3.25rem)] leading-[1.02] font-bold tracking-tight text-balance">
        Choose your
        <br />
        album
      </h1>

      <section aria-label="Choose a trip" className="-mx-gutter flex min-h-0 flex-1 flex-col">
        <TripWheel
          trips={wheelTrips}
          activeId={chosen.tripId}
          onActiveChange={setPickedId}
          onOpen={(tripId) => {
            if (!goneIds.has(tripId)) void navigate({ to: '/trips/$tripId/album', params: { tripId } })
          }}
        />
      </section>

      {gone && (
        <div className="flex shrink-0 flex-col items-center gap-2 pt-2 text-center" aria-live="polite">
          <p className="text-body-sm text-on-cover/80">
            {chosen.tripName} is gone. Its photos are still on this device until you delete them.
          </p>
          <Button variant="destructive" onClick={() => setDeleting(true)}>
            Delete album
          </Button>
        </div>
      )}

      <TripsDock current="albums" always />

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this album?"
        body={`Every photo of ${chosen.tripName} is removed from this device. Photos already backed up stay in your account. Photos still waiting to upload are lost.`}
        confirmLabel="Delete album"
        destructive
        onConfirm={() => {
          setDeleting(false)
          setPickedId(null)
          void deleteAlbum(userId, chosen.tripId).then(
            () => toast('Album deleted'),
            (e) => toast(e instanceof DeviceStorageError ? e.message : DEVICE_SAVE_FAILED),
          )
        }}
      />
    </main>
  )
}
