import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CornerDownRight, Plus } from 'lucide-react'
import * as React from 'react'
import { AccountMenu } from '@/components/account-menu'
import { ReminderBell } from '@/components/reminder-bell'
import { Cover } from '@/components/cover'
import { useNewTrip } from '@/components/new-trip'
import { PhotoCredit } from '@/components/photo-credit'
import { Button } from '@/components/ui/button'
import { coverCredit, coverTransitionName, useTripCover, type CoverImage } from '@/lib/cover-image'
import { pruneDeviceCovers, useOpeningBackgroundUrl } from '@/lib/device-db'
import { SCENERY, SCENERY_CREDIT, SCENERY_FALLBACK_COVER } from '@/lib/scenery'
import { parseRedirectSearch, sessionQuery, type AuthSearch } from '@/lib/session'
import { useForceDarkChrome } from '@/lib/theme'
import { nextTrip, openingHeadline, openingList } from '@/lib/trip-home'
import { tripsQuery } from '@/lib/trips'
import { cn } from '@/lib/utils'
import type { TripCard } from '../../shared/schema/trip-api'
import { formatDayRange } from '../../shared/time'

export const Route = createFileRoute('/')({
  validateSearch: parseRedirectSearch,
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (session.user) void context.queryClient.prefetchQuery(tripsQuery)
  },
  component: OpeningPage,
})

/**
 * The opening screen (spec 0008, AC-1 to AC-4): the first thing you see.
 * A full screen photo, the wordmark, a big serif headline and a cream pill;
 * signed in, your next trip sets the headline and your trip names sit bottom
 * right. Always dark over the photo, whatever the theme.
 */
function OpeningPage() {
  useForceDarkChrome()
  const { data } = useQuery(sessionQuery)
  const search = Route.useSearch()
  if (data?.user) return <SignedInOpening />
  return <SignedOutOpening search={search} />
}

/** The frame every version shares: the photo, the top bar, the text block, the bottom right slot. */
function OpeningFrame({
  cover,
  image,
  credit,
  transitionName,
  topBar,
  headline,
  line,
  action,
  aside,
}: {
  cover: string
  image: CoverImage | null
  credit: React.ComponentProps<typeof PhotoCredit>['credit']
  transitionName?: string
  topBar: React.ReactNode
  headline: React.ReactNode
  line?: React.ReactNode
  action: React.ReactNode
  aside?: React.ReactNode
}) {
  return (
    <main id="main" className="dark">
      <Cover
        cover={cover}
        image={image}
        priority
        style={transitionName ? { viewTransitionName: transitionName } : undefined}
        className="flex min-h-dvh w-full flex-col px-gutter pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      >
        <div aria-hidden className="absolute inset-0 -z-10 bg-scrim/25" />
        <div className="-mx-1.5 flex min-h-11 items-center gap-2">
          <div className="px-1.5 font-display text-xl italic">Trip Album</div>
          <div className="flex-1" />
          {topBar}
        </div>
        <div className="flex flex-1 flex-col justify-end gap-8 pt-16 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-4">
            <h1 className="max-w-[14ch] text-display-xl text-balance">{headline}</h1>
            {line && <p className="max-w-[34ch] text-body-sm uppercase tracking-[0.04em] text-on-cover">{line}</p>}
            <div className="flex flex-wrap gap-3 pt-2">{action}</div>
          </div>
          {aside}
        </div>
        <div className="flex min-h-10 items-end pt-6">
          <PhotoCredit credit={credit} />
        </div>
      </Cover>
    </main>
  )
}

const PILL = 'text-label tracking-[0.06em]'
const TOP_LINK =
  'press -mr-1.5 inline-flex min-h-11 items-center rounded-sm px-1.5 text-label text-on-cover'

function SignedOutOpening({ search }: { search: AuthSearch }) {
  return (
    <OpeningFrame
      cover={SCENERY_FALLBACK_COVER}
      image={SCENERY}
      credit={SCENERY_CREDIT}
      topBar={
        <Link to="/sign-in" search={search} className={TOP_LINK}>
          <span className="inline-flex items-center gap-1.5 border-b border-on-cover/70 pb-1">
            <CornerDownRight aria-hidden className="size-3.5" />
            Sign in
          </span>
        </Link>
      }
      headline={
        <>
          Plan together. Travel light.
          <br />
          Keep the <em className="italic">story</em>.
        </>
      }
      line={
        <>
          Plan with your group ·<br />
          Use it on the road ·<br />
          Keep your album
        </>
      }
      action={
        <Button asChild variant="cream" className={PILL}>
          <Link to="/sign-up" search={search}>
            <CornerDownRight aria-hidden className="size-4" />
            Get started
          </Link>
        </Button>
      }
    />
  )
}

function SignedInOpening() {
  const trips = useQuery(tripsQuery)
  const [startNewTrip, newTripElement] = useNewTrip()
  const cards = trips.data ?? []
  const next = nextTrip(cards)
  const tripImage = useTripCover(next?.id ?? '', next?.coverPhoto)
  const background = useOpeningBackgroundUrl()
  // Your own background comes first; then the next trip's photo; then the scenery (AC-1).
  const image: CoverImage = background ? { kind: 'device', url: background } : (tripImage ?? SCENERY)
  const credit = background ? null : tripImage ? coverCredit(tripImage) : SCENERY_CREDIT
  usePruneDeviceCovers(trips.data)
  const { shown, more } = openingList(cards)
  const loaded = trips.data !== undefined

  return (
    <>
      <OpeningFrame
        cover={next?.cover ?? SCENERY_FALLBACK_COVER}
        image={image}
        credit={credit}
        transitionName={next && tripImage && !background ? coverTransitionName(next.id) : undefined}
        topBar={
          <>
            <Button variant="cream" size="md" className={cn(PILL, 'hidden sm:inline-flex')} onClick={startNewTrip}>
              <Plus aria-hidden className="size-4" />
              New trip
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="New trip"
              className="bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50 sm:hidden"
              onClick={startNewTrip}
            >
              <Plus aria-hidden />
            </Button>
            <ReminderBell onCover />
            <AccountMenu />
          </>
        }
        headline={loaded ? openingHeadline(cards) : <span className="opacity-0">Loading</span>}
        line={next ? <NextLine card={next} /> : loaded && cards.length === 0 ? 'Pick a place to start your first trip' : undefined}
        action={
          loaded && cards.length === 0 ? (
            <Button variant="cream" className={PILL} onClick={startNewTrip}>
              <CornerDownRight aria-hidden className="size-4" />
              Plan a trip
            </Button>
          ) : (
            <Button asChild variant="cream" className={PILL}>
              <Link to="/trips">
                <CornerDownRight aria-hidden className="size-4" />
                See all trips
              </Link>
            </Button>
          )
        }
        aside={shown.length > 0 && <TripNames cards={shown} more={more} />}
      />
      {newTripElement}
    </>
  )
}

function NextLine({ card }: { card: TripCard }) {
  return (
    <>
      {formatDayRange(card.startDay, card.endDay)}
      {card.destinations.length > 0 && <> · {card.destinations.map((d) => d.split(',')[0]).join(' · ')}</>}
    </>
  )
}

/** Bottom right: your trips by name, live and upcoming first, then "+N more" (AC-3). */
function TripNames({ cards, more }: { cards: TripCard[]; more: number }) {
  const id = React.useId()
  return (
    <nav aria-labelledby={id} className="flex flex-col items-start gap-1 md:items-end md:text-right">
      <h2 id={id} className="flex items-center gap-2 text-label">
        <span aria-hidden className="size-1.5 rounded-full bg-on-cover" />
        Your trips
      </h2>
      <ul className="flex flex-col items-start md:items-end">
        {cards.map((c) => (
          <li key={c.id}>
            <Link
              to="/trips/$tripId"
              params={{ tripId: c.id }}
              viewTransition
              className="inline-flex min-h-11 items-center rounded-sm text-label text-on-cover/80 hover:text-on-cover"
            >
              {c.name}
            </Link>
          </li>
        ))}
        {more > 0 && (
          <li>
            <Link
              to="/trips/all"
              className="inline-flex min-h-11 items-center rounded-sm text-label text-on-cover underline underline-offset-4"
            >
              +{more} more
            </Link>
          </li>
        )}
      </ul>
    </nav>
  )
}

/** Once your trips load, your own covers for trips you're no longer in are removed from this device. */
function usePruneDeviceCovers(cards: TripCard[] | undefined) {
  const { data } = useQuery(sessionQuery)
  const userId = data?.user?.id
  React.useEffect(() => {
    if (userId && cards) void pruneDeviceCovers(userId, cards.map((c) => c.id))
  }, [userId, cards])
}
