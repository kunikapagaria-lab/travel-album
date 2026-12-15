import { useQuery } from '@tanstack/react-query'
import { Link, useLocation, useParams } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import * as React from 'react'
import { AccountMenu } from '@/components/account-menu'
import { useNewTrip } from '@/components/new-trip'
import { Button } from '@/components/ui/button'
import { tabTransition, tripTabs } from '@/lib/trip-nav'
import { tripQuery } from '@/lib/trips'
import { formatDayRange } from '../../shared/time'

const ITEM =
  'flex h-11 items-center gap-3 rounded-full px-4 text-body font-medium text-foreground transition-colors duration-(--duration-fast) hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary-foreground aria-[current=page]:hover:bg-primary'

/**
 * The laptop sidebar (spec 0018, AC-12, AC-13): from 1024px it replaces the
 * floating pill bar. App name, Trips and Albums, New trip, then inside a trip
 * the six tabs from the same list the pill bar reads, and the account menu at
 * the bottom. Trip name and dates come from the trip saved on the phone, so it
 * works offline (AC-19) and shows nothing extra until the trip is there.
 */
export function Sidebar() {
  const { tripId } = useParams({ strict: false })
  const [startNewTrip] = useNewTrip()
  // Both /trips and /trips/all are the Trips side; the router marks only /trips itself.
  const onAllTrips = useLocation({ select: (l) => l.pathname.replace(/\/$/, '') === '/trips/all' })
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-(--sidebar-w) flex-col gap-6 border-r bg-popover px-4 py-6 lg:flex">
      <p className="px-4 font-display text-2xl italic">Trip Album</p>
      <nav aria-label="App" className="flex flex-col gap-1">
        <Link to="/trips" activeOptions={{ exact: true }} aria-current={onAllTrips ? 'page' : undefined} className={ITEM}>
          Trips
        </Link>
        <Link to="/albums" search={{}} className={ITEM}>
          Albums
        </Link>
      </nav>
      <Button onClick={startNewTrip} className="w-full">
        <Plus aria-hidden />
        New trip
      </Button>
      {tripId && <TripSection tripId={tripId} />}
      <div className="mt-auto">
        <AccountMenu placement="sidebar" />
      </div>
    </aside>
  )
}

function TripSection({ tripId }: { tripId: string }) {
  const trip = useQuery(tripQuery(tripId)).data
  const finished = trip?.stage === 'completed'
  const tabs = React.useMemo(() => tripTabs(tripId, finished), [tripId, finished])
  return (
    <section className="flex min-h-0 flex-col gap-2 overflow-y-auto border-t pt-4">
      {trip && (
        <div className="flex flex-col gap-0.5 px-4">
          <h2 className="truncate text-heading">{trip.name}</h2>
          <p className="text-body-sm text-muted-foreground">{formatDayRange(trip.startDay, trip.endDay)}</p>
        </div>
      )}
      <nav aria-label={`${trip?.name ?? 'Trip'} sections`} className="flex flex-col gap-1">
        {tabs.map(({ label, icon: Icon, ...link }) => (
          <Link key={label} {...link} viewTransition={tabTransition(tabs)} className={ITEM}>
            <Icon className="size-5" strokeWidth={1.5} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </section>
  )
}
