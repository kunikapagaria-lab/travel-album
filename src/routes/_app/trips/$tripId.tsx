import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, Navigate, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Lock, MapPinOff } from 'lucide-react'
import * as React from 'react'
import { AccountMenu } from '@/components/account-menu'
import { DeleteTripButton } from '@/components/delete-trip-button'
import { AppShell } from '@/components/app-shell'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { PillNav } from '@/components/pill-nav'
import { TripBackdrop, TripHero } from '@/components/trip-deck/trip-hero'
import { noteReturn } from '@/components/trip-deck/trip-return'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAlbum } from '@/lib/album'
import { coverTransitionName } from '@/lib/cover-image'
import { useUserId } from '@/lib/device-db'
import { tripTabs } from '@/lib/trip-nav'
import { errorText, forgetTrip, isLostAccess, tripQuery } from '@/lib/trips'
import type { TripView } from '../../../../shared/schema/trip-api'

export const Route = createFileRoute('/_app/trips/$tripId')({
  loader: ({ context, params }) => void context.queryClient.prefetchQuery(tripQuery(params.tripId)),
  component: TripLayout,
})

/**
 * The trip page (spec 0005, AC-4, AC-13): the cover header and the pill bar
 * around the six tabs (spec 0018). Losing access (removed,
 * left, deleted) replaces the whole page with a plain explanation.
 */
function TripLayout() {
  const { tripId } = Route.useParams()
  const queryClient = useQueryClient()
  const trip = useQuery(tripQuery(tripId))
  const lost = isLostAccess(trip.error) ? trip.error.status : null

  React.useEffect(() => {
    if (lost) forgetTrip(queryClient, tripId)
  }, [lost, queryClient, tripId])

  if (lost) return <LostAccess status={lost} tripId={tripId} />

  if (trip.isPending) {
    // The same dark shape as the page that follows, so nothing jumps when the trip arrives.
    return (
      <main id="main" className="dark deck-page min-h-dvh bg-[#0c0906]">
        <div role="status" aria-label="Loading the trip" className="immersive-hero">
          <div className="absolute inset-x-5 bottom-2 flex flex-col gap-3">
            <Skeleton className="h-10 w-48 rounded-md" />
            <Skeleton className="h-4 w-56 rounded-sm" />
          </div>
        </div>
      </main>
    )
  }

  if (!trip.data) {
    return (
      <AppShell>
        <ErrorState
          className="pt-16"
          message={errorText(trip.error)}
          onRetry={() => void trip.refetch()}
          retrying={trip.isFetching}
        />
        <Button asChild variant="ghost" className="self-center">
          <Link to="/trips">Go to my trips</Link>
        </Button>
      </AppShell>
    )
  }

  const t = trip.data
  return <TripFrame t={t} />
}

/** Back to the deck, the way in played backwards: the page sinks away, then the picture flies home to its card. */
function useBackToDeck(tripId: string) {
  const navigate = useNavigate()
  const leaving = React.useRef(false)
  return async (e: React.MouseEvent) => {
    // A new tab or window is left to the link.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (leaving.current) return
    leaving.current = true
    const main = document.getElementById('main')
    if (main?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const out = { duration: 240, easing: 'ease-in', fill: 'forwards' as const }
      const sinking = main.animate([{ opacity: 0, translate: '0 1.5rem' }], out)
      main.nextElementSibling?.animate([{ opacity: 0 }], out)
      await sinking.finished.catch(() => undefined)
      window.scrollTo({ top: 0, behavior: 'instant' })
      noteReturn(tripId)
    }
    await navigate({ to: '/trips' })
  }
}

function TripFrame({ t }: { t: TripView }) {
  const backToDeck = useBackToDeck(t.id)
  const finished = t.stage === 'completed'
  const tabs = React.useMemo(() => tripTabs(t.id, finished), [t.id, finished])
  const pathname = useLocation({ select: (l) => l.pathname.replace(/\/$/, '') })
  const atStart = pathname === `/trips/${t.id}`
  // There is no separate front page: a trip opens on its plan (today's day once it has started), a finished one on its photos.
  if (atStart) return <Navigate to={finished ? '/trips/$tripId/album' : '/trips/$tripId/plan'} params={{ tripId: t.id }} replace />
  const hero = { ...t, memberCount: t.members.length }
  return (
    // Looks like the opened card (spec 0018 follow up): the cover melts into its own blurred colours.
    <div className="dark deck-page text-foreground">
      <TripBackdrop trip={hero} fixed />
      <AppShell
        statusStrip={false}
        className="gap-4 pt-4"
        header={
          <header className="relative">
            <TripHero trip={hero} viewTransitionName={coverTransitionName(t.id)} />
            <div className="absolute inset-x-0 top-0 flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
              <Link to="/trips" aria-label="Back" onClick={(e) => void backToDeck(e)} className="immersive-back !static">
                <ArrowLeft aria-hidden className="size-5" />
              </Link>
              <div className="flex-1" />
              {t.myRole === 'owner' && <DeleteTripButton trip={t} />}
              <AccountMenu glass />
            </div>
          </header>
        }
        nav={<PillNav items={tabs} label={`${t.name} sections`} />}
      >
        <div key={pathname} className="tab-enter flex flex-1 flex-col gap-8">
          <Outlet />
        </div>
      </AppShell>
    </div>
  )
}

/** After a trip is gone, your album of it is still on this device: say so and link to it (spec 0016, AC-25). */
function GonePhotos({ tripId }: { tripId: string }) {
  const userId = useUserId()
  const album = useAlbum(userId, tripId)
  if (!album.data) return null
  return (
    <Button asChild variant="outline">
      <Link to="/albums">Your photos of this trip are still on this device</Link>
    </Button>
  )
}

function LostAccess({ status, tripId }: { status: number; tripId: string }) {
  const gone = status === 404
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-gutter">
      <EmptyState
        as="h1"
        icon={gone ? MapPinOff : Lock}
        title={gone ? "This trip doesn't exist anymore" : "You're not in this trip"}
        description={
          gone
            ? 'Its owner deleted it, along with everything in it.'
            : 'You may have left or been removed. To join again, ask someone in the trip for the current invite link.'
        }
        action={
          <span className="flex flex-col items-center gap-3">
            <Button asChild>
              <Link to="/trips">Go to my trips</Link>
            </Button>
            <GonePhotos tripId={tripId} />
          </span>
        }
      />
    </main>
  )
}
