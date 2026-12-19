import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { MapPin } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { Hero } from '@/components/hero'
import { SharedDays } from '@/components/shared-itinerary'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { placeImage } from '@/lib/cover-image'
import { ApiRequestError } from '@/lib/api'
import { errorText } from '@/lib/trips'
import { publicShareQuery } from '@/lib/share'
import { formatDayRange } from '../../shared/time'

export const Route = createFileRoute('/s/$slug')({
  loader: ({ context, params }) => void context.queryClient.prefetchQuery(publicShareQuery(params.slug)),
  component: SharedPage,
})

/**
 * The shared itinerary (spec 0024): a read only page anyone can open, no sign in.
 * It shows the stored copy and nothing else, so it can never show tickets,
 * references, contacts or expenses (AC-9 to AC-11).
 */
function SharedPage() {
  const { slug } = Route.useParams()
  const share = useQuery(publicShareQuery(slug))

  if (share.isPending) {
    return (
      <main id="main" className="min-h-dvh">
        <Skeleton role="status" aria-label="Loading the itinerary" className="h-80 w-full rounded-none" />
      </main>
    )
  }

  if (!share.data) {
    const notShared = share.error instanceof ApiRequestError && share.error.status === 404
    return (
      <main id="main" className="grid min-h-dvh place-items-center px-gutter">
        {notShared ? (
          <EmptyState
            as="h1"
            icon={MapPin}
            title="This itinerary isn't shared"
            description="The link may have been turned off, or it may not be quite right. Ask the person who sent it."
            action={
              <Button asChild variant="ghost">
                <Link to="/">Go to Trip Album</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState
            message={errorText(share.error)}
            onRetry={() => void share.refetch()}
            retrying={share.isFetching}
          />
        )}
      </main>
    )
  }

  const { trip, days, currency } = share.data.snapshot
  return (
    <main id="main" className="min-h-dvh pb-16">
      <div className="dark">
        <Hero
          cover={trip.cover}
          image={placeImage(trip.coverPhoto)}
          headline={trip.name}
          line={[formatDayRange(trip.startDay, trip.endDay), ...trip.destinations].join(' · ')}
        />
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-gutter pt-8">
        <SharedDays days={days} currency={currency} />
        <p className="pt-4 text-center text-body-sm text-muted-foreground">Made with Trip Album</p>
      </div>
    </main>
  )
}
