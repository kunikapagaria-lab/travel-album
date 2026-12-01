import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { AccountMenu } from '@/components/account-menu'
import { ReminderBell } from '@/components/reminder-bell'
import { AppShell } from '@/components/app-shell'
import { ErrorState } from '@/components/empty-state'
import { NoTrips, useNewTrip } from '@/components/new-trip'
import { PageHeader } from '@/components/page-header'
import { NewTripCard, TripPhotoCard } from '@/components/trip-photo-card'
import { Skeleton } from '@/components/ui/skeleton'
import { gridOrder } from '@/lib/trip-home'
import { errorText, tripsQuery } from '@/lib/trips'

export const Route = createFileRoute('/_app/trips/all')({
  loader: ({ context }) => void context.queryClient.prefetchQuery(tripsQuery),
  component: AllTripsPage,
})

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-3 sm:gap-4'
const TILE_SIZES = '(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw'

/** Every trip as a grid of photo tiles: live, upcoming, then past (spec 0008, AC-8, AC-9). */
function AllTripsPage() {
  const trips = useQuery(tripsQuery)
  const [startNewTrip, newTripElement] = useNewTrip()

  let body: React.ReactNode
  if (trips.isPending) {
    body = (
      <div role="status" aria-label="Loading your trips" className={GRID}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
        ))}
      </div>
    )
  } else if (trips.isError && !trips.data) {
    body = <ErrorState message={errorText(trips.error)} onRetry={() => void trips.refetch()} retrying={trips.isFetching} />
  } else if (trips.data.length === 0) {
    body = <NoTrips onNewTrip={startNewTrip} />
  } else {
    body = (
      <ul className={GRID} aria-label="All your trips">
        <li>
          <NewTripCard shape="tile" onClick={startNewTrip} />
        </li>
        {gridOrder(trips.data).map((card) => (
          <li key={card.id}>
            <TripPhotoCard
              card={card}
              shape="tile"
              sizes={TILE_SIZES}
              link={<Link to="/trips/$tripId" params={{ tripId: card.id }} viewTransition />}
            />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <AppShell
      header={
        <PageHeader
          back={<Link to="/trips" />}
          display="All trips"
          title={trips.data ? `${trips.data.length} ${trips.data.length === 1 ? 'trip' : 'trips'}` : 'Your trips'}
          actions={
            <>
              <ReminderBell />
              <AccountMenu />
            </>
          }
        />
      }
    >
      {body}
      {newTripElement}
    </AppShell>
  )
}
