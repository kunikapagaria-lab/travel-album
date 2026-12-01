import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, Outlet } from '@tanstack/react-router'
import { Lock, MapPinOff } from 'lucide-react'
import * as React from 'react'
import { AppShell } from '@/components/app-shell'
import { AvatarStack } from '@/components/avatar-stack'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { Hero } from '@/components/hero'
import { PillNav, type PillNavItem } from '@/components/pill-nav'
import { ReminderBell } from '@/components/reminder-bell'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { coverTransitionName, useTripCover } from '@/lib/cover-image'
import { NAV_ICONS } from '@/lib/icons'
import { errorText, forgetTrip, isLostAccess, tripQuery } from '@/lib/trips'
import type { TripView } from '../../../../shared/schema/trip-api'
import { formatDayRange } from '../../../../shared/time'

export const Route = createFileRoute('/_app/trips/$tripId')({
  loader: ({ context, params }) => void context.queryClient.prefetchQuery(tripQuery(params.tripId)),
  component: TripLayout,
})

/**
 * The trip page (spec 0005, AC-4, AC-13): the cover header and the pill bar
 * around the Today, Plan, Tickets and More tabs. Losing access (removed,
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

  const nav = React.useMemo<PillNavItem[]>(
    () => [
      { label: 'Today', icon: NAV_ICONS.today, to: '/trips/$tripId', params: { tripId }, activeOptions: { exact: true } },
      { label: 'Plan', icon: NAV_ICONS.plan, to: '/trips/$tripId/plan', params: { tripId } },
      { label: 'Tickets', icon: NAV_ICONS.tickets, to: '/trips/$tripId/tickets', params: { tripId } },
      { label: 'More', icon: NAV_ICONS.more, to: '/trips/$tripId/more', params: { tripId } },
    ],
    [tripId],
  )

  if (lost) return <LostAccess status={lost} />

  if (trip.isPending) {
    return (
      <AppShell statusStrip={false} header={<Skeleton className="min-h-[44vh] w-full rounded-none" />}>
        <div role="status" aria-label="Loading the trip" className="flex flex-col gap-3 pt-8">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      </AppShell>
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
  return <TripFrame t={t} nav={nav} />
}

function TripFrame({ t, nav }: { t: TripView; nav: PillNavItem[] }) {
  const image = useTripCover(t.id, t.coverPhoto)
  const range = formatDayRange(t.startDay, t.endDay)
  return (
    <AppShell
      statusStrip={false}
      className="pt-8"
      header={
        <Hero
          cover={t.cover}
          image={image}
          viewTransitionName={coverTransitionName(t.id)}
          size="header"
          back={<Link to="/trips" />}
          topBar={
            <>
              <ReminderBell onCover />
              <ThemeToggle variant="cream" />
            </>
          }
          headline={t.name}
          line={[range, ...t.destinations].join(' · ')}
        >
          <AvatarStack names={t.members.map((m) => m.name)} surface="cover" className="pt-1" />
        </Hero>
      }
      nav={<PillNav items={nav} label={`${t.name} sections`} />}
    >
      <Outlet />
    </AppShell>
  )
}

function LostAccess({ status }: { status: number }) {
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
          <Button asChild>
            <Link to="/trips">Go to my trips</Link>
          </Button>
        }
      />
    </main>
  )
}
