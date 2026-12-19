import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import * as React from 'react'
import { AccountMenu } from '@/components/account-menu'
import { AppShell } from '@/components/app-shell'
import { ErrorState } from '@/components/empty-state'
import { NoTrips, useNewTrip } from '@/components/new-trip'
import { InlineTripSearch } from '@/components/trip-search'
import { TripsDock } from '@/components/trips-dock'
import { TripDeck } from '@/components/trip-deck/trip-deck'
import { NewTripCard } from '@/components/trip-photo-card'
import { Skeleton } from '@/components/ui/skeleton'
import { chronological, focusIndex, matchesTrip } from '@/lib/trip-home'
import { useDefaultCovers } from '@/lib/default-cover'
import { useForceDarkChrome } from '@/lib/theme'
import { errorText, tripsQuery } from '@/lib/trips'

export const Route = createFileRoute('/_app/trips/')({
  loader: ({ context }) => void context.queryClient.prefetchQuery(tripsQuery),
  component: TripsCarouselPage,
})

/**
 * Every trip as tall photo cards in one sideways row (spec 0008, AC-6, AC-7, AC-9),
 * then the install nudge while the app is not installed (spec 0011, AC-1).
 */
function TripsCarouselPage() {
  const trips = useQuery(tripsQuery)
  const [startNewTrip, newTripElement] = useNewTrip()
  const count = trips.data?.length ?? 0
  // The photo backdrop is always dark, so the page is too, whatever the theme.
  useForceDarkChrome()
  const sorted = React.useMemo(() => chronological(trips.data ?? []), [trips.data])
  useDefaultCovers(trips.data)
  // Null while the search is closed.
  const [query, setQuery] = React.useState<string | null>(null)
  const searching = !!query?.trim()
  const shown = React.useMemo(
    () => (searching ? sorted.filter((t) => matchesTrip(t, query!)) : sorted),
    [sorted, searching, query],
  )

  let body: React.ReactNode
  if (trips.isPending) {
    body = <CarouselSkeleton />
  } else if (trips.isError && !trips.data) {
    body = (
      <ErrorState message={errorText(trips.error)} onRetry={() => void trips.refetch()} retrying={trips.isFetching} />
    )
  } else if (trips.data.length === 0) {
    body = <NoTrips onNewTrip={startNewTrip} />
  } else if (shown.length === 0) {
    body = (
      <p role="status" className="deck-none">
        No trip matches
      </p>
    )
  } else {
    body = (
      <TripDeck
        label="Your trips, oldest on the left"
        cards={shown}
        initialIndex={focusIndex(shown)}
        // A search shows only what it found.
        trailing={searching ? undefined : <NewTripCard onClick={startNewTrip} className="deck-new" />}
      />
    )
  }

  return (
    // Exactly the screen high and not scrollable: the cards sit in the middle and nothing moves under your thumb.
    <div className="dark deck-page h-dvh overflow-hidden overscroll-none text-foreground">
      <AppShell
        wide
        header={
          <header className="flex min-h-14 items-center justify-between gap-3 px-page pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-4">
            <h1 className="sr-only">Trips</h1>
            <AccountMenu glass glassTrigger />
            {count > 0 && (
              <InlineTripSearch query={query} onChange={setQuery} results={searching ? shown : undefined} />
            )}
          </header>
        }
        nav={<TripsDock />}
      >
        {/* The cards sit around the middle of the screen. */}
        <div className="flex flex-1 flex-col justify-center">{body}</div>
        {newTripElement}
      </AppShell>
    </div>
  )
}

function CarouselSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your trips"
      className="mx-page-bleed flex justify-center gap-6 overflow-hidden py-6"
    >
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="aspect-[3/4] w-[min(72vw,20rem)] shrink-0 rounded-xl" />
      ))}
    </div>
  )
}
