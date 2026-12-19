import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import * as React from 'react'
import { MemberAvatar, useTripView } from '../-trip-parts'
import { SectionHeader } from '@/components/section-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAlbum, useBlobUrl, useTripPhotos, type AlbumPhoto } from '@/lib/album'
import { bookingsQuery } from '@/lib/bookings'
import { itemsQuery } from '@/lib/items'
import { formatMoney, moneyQuery } from '@/lib/money'
import {
  categoryRows,
  dayCount,
  daysText,
  distinctPlaces,
  endedEarly,
  paymentLines,
  personName,
  pickPhotos,
  summaryTiles,
} from '@/lib/summary-rules'
import { tripQuery } from '@/lib/trips'
import type { MemberView } from '../../../../../shared/schema/trip-api'
import { totalSpent } from '../../../../../shared/spend'

export const Route = createFileRoute('/_app/trips/$tripId/summary')({
  // Only a finished trip has a summary; any other stage goes to Plan (spec 0023, AC-3).
  beforeLoad: async ({ context, params }) => {
    const trip = await context.queryClient.ensureQueryData(tripQuery(params.tripId)).catch(() => null)
    if (trip && trip.stage !== 'completed') {
      throw redirect({ to: '/trips/$tripId/plan', params: { tripId: params.tripId }, replace: true })
    }
  },
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(itemsQuery(params.tripId))
    void context.queryClient.prefetchQuery(bookingsQuery(params.tripId))
    void context.queryClient.prefetchQuery(moneyQuery(params.tripId))
  },
  component: SummaryTab,
})

/** A query that has either answered or cannot (offline, failed). A part waits for this, so it never flashes empty then fills (AC-15). */
const settled = (q: { data: unknown; fetchStatus: string }) => q.data !== undefined || q.fetchStatus !== 'fetching'

const card = 'rounded-xl bg-card shadow-card'
const linkClass = 'min-h-11 justify-start'

/**
 * Summary (spec 0023): a recap of a finished trip, worked out on this phone from
 * what is already saved. It adds no server call, so it also opens with no signal
 * (AC-13, AC-14). The cover, name and dates are the trip page's own header.
 */
function SummaryTab() {
  const { tripId } = Route.useParams()
  const { user } = Route.useRouteContext()
  const trip = useTripView(tripId)
  const days = dayCount(trip.startDay, trip.endDay)

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="px-1 text-display-sm">{daysText(days)}</p>
        {endedEarly(trip) && (
          <p className="px-1 text-body-sm text-muted-foreground">
            You ended this trip early.{' '}
            <Link
              to="/trips/$tripId/settings"
              params={{ tripId }}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              Open Settings
            </Link>
          </p>
        )}
      </div>
      <Numbers tripId={tripId} days={days} companions={trip.members.length} />
      <Going members={trip.members} youId={user.id} />
      <YourPhotos tripId={tripId} userId={user.id} />
      <Money tripId={tripId} />
      <nav aria-label="More about this trip" className="flex flex-col gap-1">
        <Button asChild variant="ghost" className={linkClass}>
          <Link to="/trips/$tripId/album" params={{ tripId }}>
            Open the album
          </Link>
        </Button>
        <Button asChild variant="ghost" className={linkClass}>
          <Link to="/trips/$tripId/plan" params={{ tripId }}>
            Open the itinerary
          </Link>
        </Button>
      </nav>
    </>
  )
}

function Numbers({ tripId, days, companions }: { tripId: string; days: number; companions: number }) {
  const items = useQuery(itemsQuery(tripId))
  const bookings = useQuery(bookingsQuery(tripId))
  const places = React.useMemo(() => distinctPlaces(items.data ?? []), [items.data])
  if (!settled(items) || !settled(bookings)) return <Skeleton aria-hidden className="h-20 rounded-xl" />
  const tiles = summaryTiles({ days, places, bookings: bookings.data?.length ?? 0, companions })
  return (
    <section aria-labelledby="sum-numbers" className="flex flex-col">
      <SectionHeader id="sum-numbers" title="Trip in numbers" />
      <ul className={`${card} grid grid-cols-2 gap-px overflow-hidden bg-border sm:grid-cols-4`}>
        {tiles.map((t) => (
          <li key={t.key} className="flex flex-col gap-0.5 bg-card px-4 py-3">
            <span className="text-display-sm">{t.count}</span>
            <span className="text-body-sm text-muted-foreground">{t.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Going({ members, youId }: { members: MemberView[]; youId: string }) {
  return (
    <section aria-labelledby="sum-going" className="flex flex-col">
      <SectionHeader id="sum-going" title="Who's going" />
      <ul className={`${card} divide-y divide-border overflow-hidden`}>
        {members.map((m) => (
          <li key={m.userId} className="flex min-h-14 items-center gap-3 px-4 py-2">
            <MemberAvatar member={m} />
            <span className="text-body">
              {m.name}
              {m.userId === youId && <span className="text-muted-foreground"> (you)</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Your own photos only, read from this phone's database. Nothing here is ever sent anywhere (AC-13). */
function YourPhotos({ tripId, userId }: { tripId: string; userId: string }) {
  const photos = useTripPhotos(userId, tripId)
  const album = useAlbum(userId, tripId)
  const pick = React.useMemo(
    () => pickPhotos(photos.data, album.data?.coverPhotoId ?? null),
    [photos.data, album.data?.coverPhotoId],
  )
  // Left out until both answers are in, and when this browser cannot keep photos at all.
  if (!photos.ready || !album.ready || photos.failed) return null
  return (
    <section aria-labelledby="sum-photos" className="flex flex-col">
      <SectionHeader id="sum-photos" title="Your photos" />
      {pick.kind === 'photos' || pick.kind === 'cover' ? (
        <ul className="grid grid-cols-3 gap-1.5">
          {pick.photos.map((p, i) => (
            <li key={p.id} className={pick.kind === 'cover' ? 'col-span-2 row-span-2' : undefined}>
              <PhotoTile
                photo={p}
                label={`Photo ${i + 1} of ${pick.photos.length}${p.favorite ? ', favorite' : ''}`}
                tripId={tripId}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Button asChild variant="ghost" className={linkClass}>
          <Link to="/trips/$tripId/album" params={{ tripId }}>
            {pick.kind === 'open-album' ? 'Open your album' : 'Add photos to your album'}
          </Link>
        </Button>
      )}
    </section>
  )
}

function PhotoTile({ photo, label, tripId }: { photo: AlbumPhoto; label: string; tripId: string }) {
  const url = useBlobUrl(photo.thumb)
  return (
    <Link
      to="/trips/$tripId/album"
      params={{ tripId }}
      search={{ photo: photo.id }}
      aria-label={label}
      className="block aspect-square overflow-hidden rounded-lg bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {url && <img src={url} alt="" draggable={false} className="size-full object-cover" />}
    </Link>
  )
}

/** Totals come from the same shared functions as the Money tab (AC-10). Left out with no expenses or no saved data (AC-11, AC-14). */
function Money({ tripId }: { tripId: string }) {
  const trip = useTripView(tripId)
  const money = useQuery(moneyQuery(tripId))
  const expenses = React.useMemo(() => money.data?.expenses ?? [], [money.data])
  const lines = React.useMemo(() => paymentLines(expenses, money.data?.settlements ?? []), [expenses, money.data])
  const rows = React.useMemo(() => categoryRows(expenses), [expenses])
  if (!settled(money)) return <Skeleton aria-hidden className="h-40 rounded-xl" />
  if (!money.data || expenses.length === 0) return null
  const fmt = (a: string) => formatMoney(a, trip.currency)
  const name = (id: string) => personName(id, trip.members, money.data.formerMembers)
  return (
    <section aria-labelledby="sum-money" className="flex flex-col">
      <SectionHeader id="sum-money" title="Money" />
      <div className={`${card} flex flex-col gap-4 px-4 py-4`}>
        <div className="flex flex-col gap-0.5">
          <span className="text-body-sm text-muted-foreground">Total spent</span>
          <span className="text-display-sm">{fmt(totalSpent(expenses))}</span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <li key={r.category} className="flex items-baseline justify-between gap-3 text-body">
              <span>{r.label}</span>
              <span>{fmt(r.amount)}</span>
            </li>
          ))}
        </ul>
        {lines.length === 0 ? (
          <p className="text-body">All settled up</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {lines.map((l) => (
              <li key={`${l.from}-${l.to}`} className="text-body">
                {name(l.from)} pays {name(l.to)} {fmt(l.amount)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button asChild variant="ghost" className={linkClass}>
        <Link to="/trips/$tripId/money" params={{ tripId }}>
          Open Money
        </Link>
      </Button>
    </section>
  )
}
