import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Images, X } from 'lucide-react'
import * as React from 'react'
import { AlbumsWheel } from '@/components/albums-wheel'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { refreshAlbum, useAlbums } from '@/lib/album'
import { tripsQuery } from '@/lib/trips'

export const Route = createFileRoute('/_app/albums')({
  component: AlbumsPage,
})

/**
 * Albums (spec 0016, AC-23 to AC-25; spec 0018): every album you keep on this
 * device, including those of trips you have left or that were deleted, as a
 * full screen gallery. The app never deletes a photo on its own; you choose.
 */
function AlbumsPage() {
  const { user } = Route.useRouteContext()
  const albums = useAlbums(user.id)
  const trips = useQuery(tripsQuery)

  // A trip is gone only when your trip list loaded and no longer has it (AC-25).
  const known = React.useMemo(() => (trips.data ? new Set(trips.data.map((t) => t.id)) : null), [trips.data])

  React.useEffect(() => {
    if (!trips.data) return
    for (const t of trips.data) void refreshAlbum(user.id, { id: t.id, name: t.name, startDay: t.startDay, endDay: t.endDay })
  }, [trips.data, user.id])

  const sorted = React.useMemo(() => [...albums.data].sort((a, b) => b.startDay.localeCompare(a.startDay)), [albums.data])
  const goneIds = React.useMemo(() => new Set(known ? sorted.filter((a) => !known.has(a.tripId)).map((a) => a.tripId) : []), [known, sorted])

  if (albums.ready && !albums.failed && sorted.length > 0) {
    return <AlbumsWheel albums={sorted} userId={user.id} goneIds={goneIds} />
  }

  return (
    <main id="main" className="dark flex min-h-dvh flex-col px-gutter pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      <div className="-mx-1.5 flex min-h-11 items-center">
        <Button asChild size="icon" variant="ghost" aria-label="Close, back to your trips">
          <Link to="/trips">
            <X aria-hidden strokeWidth={1.5} />
          </Link>
        </Button>
      </div>
      <h1 className="sr-only">Albums</h1>
      {!albums.ready ? (
        <div role="status" aria-label="Loading your albums" className="flex flex-col gap-3 pt-6">
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : albums.failed ? (
        <p role="alert" className="mt-6 rounded-xl bg-card px-4 py-3 text-body shadow-card">This browser can't keep photos on this device</p>
      ) : (
        <EmptyState
          icon={Images}
          title="No photos on this device yet"
          description="Add photos from a trip's Album. They stay on this device and your companions never see them."
          action={
            <Button asChild>
              <Link to="/trips">Go to my trips</Link>
            </Button>
          }
          className="flex-1 justify-center"
        />
      )}
    </main>
  )
}
