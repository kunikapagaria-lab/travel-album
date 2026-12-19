import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, Navigate, useNavigate } from '@tanstack/react-router'
import { CornerDownRight, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { FormMessage } from '@/components/auth-layout'
import { Hero } from '@/components/hero'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { ApiRequestError } from '@/lib/api'
import { useOnline } from '@/lib/hooks'
import { sessionQuery } from '@/lib/session'
import { useForceDarkChrome } from '@/lib/theme'
import { errorText, inviteQuery, OFFLINE_SAVE, useJoinTrip } from '@/lib/trips'
import { placeImage } from '@/lib/cover-image'
import { LIMITS } from '../../shared/limits'
import { formatDayRange } from '../../shared/time'

export const Route = createFileRoute('/join/$token')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(sessionQuery)
    void context.queryClient.prefetchQuery(inviteQuery(params.token))
  },
  component: JoinPage,
})

const BROKEN = "This invite link doesn't work anymore. Ask for a new one."

/**
 * An invite link (spec 0005, AC-8, AC-9). Public: signed out you see the
 * cover, name, dates and head count, then sign up or in and come back here.
 * Signed in you join as an editor; already in the trip, you go straight in.
 * Always dark over the cover, like the welcome screen.
 */
function JoinPage() {
  useForceDarkChrome()
  const { token } = Route.useParams()
  const session = useQuery(sessionQuery)
  const invite = useQuery(inviteQuery(token))
  const join = useJoinTrip(token)
  const online = useOnline()
  const navigate = useNavigate()
  const back = { redirect: `/join/${token}` }

  const wordmark = (
    <Link to="/" className="rounded-sm">
      Trip Album
    </Link>
  )

  if (invite.data?.memberTripId) {
    return <Navigate to="/trips/$tripId" params={{ tripId: invite.data.memberTripId }} replace />
  }

  if (invite.isPending || session.isPending) {
    return (
      <main id="main" className="dark">
        <Skeleton role="status" aria-label="Loading the invite" className="min-h-dvh w-full rounded-none" />
      </main>
    )
  }

  const broken = invite.error instanceof ApiRequestError && invite.error.status === 404
  if (!invite.data || broken) {
    return (
      <main id="main" className="dark">
        <Hero
          cover="dusk"
          size="full"
          tint
          wordmark={wordmark}
          headline={broken ? 'This link has expired' : "Couldn't open the invite"}
          line={broken ? BROKEN : errorText(invite.error)}
          action={
            broken ? (
              <Button asChild variant="cream">
                <Link to="/">Go to Trip Album</Link>
              </Button>
            ) : (
              <Button variant="cream" onClick={() => void invite.refetch()} loading={invite.isFetching}>
                Try again
              </Button>
            )
          }
        />
      </main>
    )
  }

  const p = invite.data
  const signedIn = !!session.data?.user
  const going = `${p.memberCount} ${p.memberCount === 1 ? 'person' : 'people'} going`

  const joinNow = async () => {
    try {
      const { tripId } = await join.mutateAsync()
      toast(`You joined ${p.name}`)
      await navigate({ to: '/trips/$tripId', params: { tripId }, replace: true })
    } catch {
      // The preview reloads after a failed join and shows why (full, or the link was reset).
    }
  }

  let action: ReactNode
  if (p.full) {
    action = <p className="text-body font-semibold text-on-cover">This trip is full ({LIMITS.members} people).</p>
  } else if (!signedIn) {
    action = (
      <>
        <Button asChild variant="cream" className="text-label tracking-[0.06em]">
          <Link to="/sign-up" search={back}>
            <CornerDownRight aria-hidden className="size-4" />
            Sign up to join
          </Link>
        </Button>
        <Button asChild variant="ghost" className="text-on-cover hover:bg-scrim/40">
          <Link to="/sign-in" search={back}>
            Sign in
          </Link>
        </Button>
      </>
    )
  } else {
    action = (
      <Button variant="cream" onClick={() => void joinNow()} loading={join.isPending} disabled={!online}>
        <CornerDownRight aria-hidden className="size-4" />
        Join trip
      </Button>
    )
  }

  return (
    <main id="main" className="dark">
      <Hero
        cover={p.cover}
        image={placeImage(p.coverPhoto)}
        size="full"
        tint
        wordmark={wordmark}
        headline={p.name}
        line={`You're invited · ${formatDayRange(p.startDay, p.endDay)}`}
        action={action}
      >
        <p className="flex items-center gap-2 text-body text-on-cover">
          <Users className="size-5" strokeWidth={1.5} aria-hidden />
          {going}
        </p>
        {signedIn && !p.full && !online && (
          <div className="max-w-md">
            <FormMessage tone="note">{OFFLINE_SAVE}</FormMessage>
          </div>
        )}
        {join.isError && !(join.error instanceof ApiRequestError && join.error.status === 409 && p.full) && (
          <div className="max-w-md">
            <FormMessage>
              {join.error instanceof ApiRequestError && join.error.status === 404 ? BROKEN : errorText(join.error)}
            </FormMessage>
          </div>
        )}
      </Hero>
    </main>
  )
}
