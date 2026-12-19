import { useQuery } from '@tanstack/react-query'
import { initials } from '@/components/avatar-stack'
import { InviteSheet } from '@/components/invite-sheet'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { inviteLink, tripQuery, useResetInvite } from '@/lib/trips'
import { cn } from '@/lib/utils'
import type { MemberView, TripView } from '../../../../shared/schema/trip-api'

/**
 * Route level pieces shared by the trip tabs (not a route: the `-` prefix
 * keeps the router from picking it up). These may use queries and mutations;
 * the components they render take plain props.
 */

/** The loaded trip. The trip layout renders its tabs only once it has the data. */
export function useTripView(tripId: string): TripView {
  const { data } = useQuery(tripQuery(tripId))
  if (!data) throw new Error('The trip layout renders tabs only after the trip loads')
  return data
}

/** The invite sheet wired to this trip's reset link mutation. */
export function TripInviteSheet({
  trip,
  open,
  onOpenChange,
}: {
  trip: TripView
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const reset = useResetInvite(trip.id)
  return (
    <InviteSheet
      open={open}
      onOpenChange={onOpenChange}
      tripName={trip.name}
      link={trip.inviteToken ? inviteLink(trip.inviteToken) : null}
      canReset={trip.myRole === 'owner'}
      onReset={() => reset.mutateAsync()}
    />
  )
}

export function MemberAvatar({
  member,
  className,
}: {
  member: Pick<MemberView, 'name' | 'image'>
  className?: string
}) {
  return (
    <Avatar aria-hidden className={cn('size-10', className)}>
      {member.image && <AvatarImage src={member.image} alt="" />}
      <AvatarFallback>{initials(member.name)}</AvatarFallback>
    </Avatar>
  )
}

export const roleLabel = (role: MemberView['role']) => (role === 'owner' ? 'Owner' : 'Editor')
