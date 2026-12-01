import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { LayoutGrid, Plus } from 'lucide-react'
import { AccountMenu } from '@/components/account-menu'
import { ReminderBell } from '@/components/reminder-bell'
import { AppShell } from '@/components/app-shell'
import { ErrorState } from '@/components/empty-state'
import { InstallCard } from '@/components/install-card'
import { NoTrips, useNewTrip } from '@/components/new-trip'
import { PageHeader } from '@/components/page-header'
import { TripCarousel } from '@/components/trip-carousel'
import { NewTripCard, TripPhotoCard } from '@/components/trip-photo-card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { chronological, focusIndex } from '@/lib/trip-home'
import { errorText, tripsQuery } from '@/lib/trips'
import type { TripCard } from '../../../../shared/schema/trip-api'

export const Route = createFileRoute('/_app/trips/')({
  loader: ({ context }) => void context.queryClient.prefetchQuery(tripsQuery),
  component: TripsCarouselPage,
})

const CARD_SIZES = '(min-width: 640px) 24rem, 78vw'

/**
 * Every trip as tall photo cards in one sideways row (spec 0008, AC-6, AC-7, AC-9),
 * then the install nudge while the app is not installed (spec 0011, AC-1).
 */
function TripsCarouselPage() {
  const trips = useQuery(tripsQuery)
  const [startNewTrip, newTripElement] = useNewTrip()
  const count = trips.data?.length ?? 0

  let body: React.ReactNode
  if (trips.isPending) {
    body = <CarouselSkeleton />
  } else if (trips.isError && !trips.data) {
    body = <ErrorState message={errorText(trips.error)} onRetry={() => void trips.refetch()} retrying={trips.isFetching} />
  } else if (trips.data.length === 0) {
    body = <NoTrips onNewTrip={startNewTrip} />
  } else {
    const sorted = chronological(trips.data)
    body = (
      <TripCarousel<TripCard>
        label="Your trips, oldest on the left"
        items={sorted}
        getKey={(t) => t.id}
        initialIndex={focusIndex(sorted)}
        className="mx-bleed"
        renderItem={(card) => (
          <TripPhotoCard
            card={card}
            sizes={CARD_SIZES}
            link={<Link to="/trips/$tripId" params={{ tripId: card.id }} viewTransition />}
          />
        )}
        trailing={<NewTripCard onClick={startNewTrip} />}
      />
    )
  }

  return (
    <AppShell
      header={
        <PageHeader
          back={<Link to="/" />}
          display="Trips"
          title={count === 0 ? 'Where to next?' : `${count} ${count === 1 ? 'trip' : 'trips'}, swipe through them`}
          actions={
            <>
              {count > 0 && (
                <Button asChild variant="ghost">
                  <Link to="/trips/all">
                    <LayoutGrid aria-hidden />
                    See all
                  </Link>
                </Button>
              )}
              <Button size="icon" className="sm:hidden" aria-label="New trip" onClick={startNewTrip}>
                <Plus aria-hidden />
              </Button>
              <Button className="hidden sm:inline-flex" onClick={startNewTrip}>
                <Plus aria-hidden />
                New trip
              </Button>
              <ReminderBell />
              <AccountMenu />
            </>
          }
        />
      }
    >
      {body}
      <InstallCard />
      {newTripElement}
    </AppShell>
  )
}

function CarouselSkeleton() {
  return (
    <div role="status" aria-label="Loading your trips" className="mx-bleed flex justify-center gap-6 overflow-hidden py-6">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="aspect-[3/4] w-[min(78vw,24rem)] shrink-0 rounded-xl" />
      ))}
    </div>
  )
}
