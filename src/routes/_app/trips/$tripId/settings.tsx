import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronRight,
  Crown,
  Ellipsis,
  Flag,
  ImageIcon,
  LogOut,
  Pencil,
  Play,
  Trash2,
  Undo2,
  UserMinus,
  UserPlus,
} from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CoverSheet } from '@/components/cover-sheet'
import { DeleteTripDialog } from '@/components/delete-trip-dialog'
import { ListGroup, ListRow } from '@/components/list-row'
import { SectionHeader } from '@/components/section-header'
import { TripFormSheet } from '@/components/trip-form-sheet'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { toast } from '@/components/ui/sonner'
import { useOnline } from '@/lib/hooks'
import {
  errorText,
  forgetTrip,
  useDeleteTrip,
  useHandOver,
  useLeaveTrip,
  useOtherTrips,
  useRemoveMember,
  useSetStage,
  useUpdateTrip,
} from '@/lib/trips'
import { LIMITS } from '../../../../../shared/limits'
import type { Currency } from '../../../../../shared/currency'
import type { MemberView } from '../../../../../shared/schema/trip-api'
import { formatDayRange } from '../../../../../shared/time'
import { MemberAvatar, roleLabel, TripInviteSheet, useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/settings')({
  component: SettingsPage,
})

type Pending = { kind: 'owner' | 'remove'; member: MemberView } | { kind: 'leave' } | { kind: 'delete' } | null

/**
 * Trip settings (spec 0018, AC-9; was More): trip details, invite, members and
 * the leave or delete actions. The server checks every action again (AC-15);
 * hiding a button here is only for clarity.
 */
function SettingsPage() {
  const { tripId } = Route.useParams()
  const trip = useTripView(tripId)
  const { user } = Route.useRouteContext()
  const online = useOnline()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const update = useUpdateTrip(tripId)
  const otherTrips = useOtherTrips(tripId)
  const setStage = useSetStage(tripId)
  const handOver = useHandOver(tripId)
  const remove = useRemoveMember(tripId)
  const leave = useLeaveTrip(tripId)
  const del = useDeleteTrip(tripId)

  const [editing, setEditing] = React.useState(false)
  const [inviting, setInviting] = React.useState(false)
  const [coverOpen, setCoverOpen] = React.useState(false)
  const [pending, setPending] = React.useState<Pending>(null)
  const ids = { trip: React.useId(), members: React.useId(), leave: React.useId() }

  const isOwner = trip.myRole === 'owner'
  const alone = trip.members.length === 1
  const close = (open: boolean) => !open && setPending(null)

  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action()
      toast(done)
    } catch (e) {
      toast(errorText(e))
    }
  }

  const leaveTrip = async () => {
    try {
      await leave.mutateAsync()
    } catch (e) {
      toast(errorText(e))
      return
    }
    await navigate({ to: '/trips', replace: true })
    forgetTrip(queryClient, tripId)
    toast(`You left ${trip.name}`)
  }

  const deleteTrip = async () => {
    await del.mutateAsync()
    setPending(null)
    await navigate({ to: '/trips', replace: true })
    forgetTrip(queryClient, tripId)
    toast('Trip deleted')
  }

  return (
    <>
      <Link
        to="/trips/$tripId"
        params={{ tripId }}
        className="press -ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-sm px-2 text-body-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to the trip
      </Link>
      <h2 className="text-display-sm">Trip settings</h2>

      {!online && <FormMessage tone="note">Members, leaving and deleting need a connection.</FormMessage>}

      <section aria-labelledby={ids.trip} className="flex flex-col gap-3">
        <SectionHeader id={ids.trip} title="Trip" />
        <ListGroup>
          {trip.stage === 'planning' && (
            <ListRow asChild icon={Play} title="Start trip now" meta="Begin the trip before its first day">
              <button
                type="button"
                disabled={setStage.isPending}
                onClick={() => void run(() => setStage.mutateAsync({ stageOverride: 'live' }), 'Trip started')}
                className="disabled:opacity-50"
              />
            </ListRow>
          )}
          {trip.stage === 'live' && (
            <ListRow asChild icon={Flag} title="End trip now" meta="Finish the trip before its last day">
              <button
                type="button"
                disabled={setStage.isPending}
                onClick={() => void run(() => setStage.mutateAsync({ stageOverride: 'completed' }), 'Trip ended')}
                className="disabled:opacity-50"
              />
            </ListRow>
          )}
          {trip.stageOverride && trip.stageOverride !== 'planning' && (
            <ListRow
              asChild
              icon={Undo2}
              title="Follow the trip dates again"
              meta="Undo starting or ending the trip by hand"
            >
              <button
                type="button"
                disabled={setStage.isPending}
                onClick={() =>
                  void run(() => setStage.mutateAsync({ stageOverride: null }), 'Following the trip dates')
                }
                className="disabled:opacity-50"
              />
            </ListRow>
          )}
          <ListRow
            asChild
            icon={Pencil}
            title="Trip details"
            meta={`${trip.name} · ${formatDayRange(trip.startDay, trip.endDay)}`}
            trailing={<ChevronRight className="size-5" aria-hidden />}
          >
            <button type="button" onClick={() => setEditing(true)} />
          </ListRow>
          <ListRow
            asChild
            icon={ImageIcon}
            title="Cover"
            meta={
              trip.coverPhoto
                ? `Photo of ${trip.coverPhoto.place} by ${trip.coverPhoto.credit.name}`
                : 'Colour cover, no photo yet'
            }
            trailing={<ChevronRight className="size-5" aria-hidden />}
          >
            <button type="button" onClick={() => setCoverOpen(true)} />
          </ListRow>
          <ListRow
            asChild
            icon={UserPlus}
            title="Invite people"
            meta={`${trip.members.length} of ${LIMITS.members} people`}
            trailing={<ChevronRight className="size-5" aria-hidden />}
          >
            <button type="button" onClick={() => setInviting(true)} />
          </ListRow>
        </ListGroup>
      </section>

      <section aria-labelledby={ids.members} className="flex flex-col gap-3">
        <SectionHeader id={ids.members} title={`Members · ${trip.members.length}`} />
        <ListGroup>
          {trip.members.map((m) => {
            const me = m.userId === user.id
            return (
              <ListRow
                key={m.userId}
                leading={<MemberAvatar member={m} />}
                title={me ? `${m.name} (you)` : m.name}
                meta={m.email ?? undefined}
                trailing={
                  <>
                    <Chip variant={m.role === 'owner' ? 'success' : 'neutral'}>{roleLabel(m.role)}</Chip>
                    {isOwner && !me && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`Actions for ${m.name}`} disabled={!online}>
                            <Ellipsis strokeWidth={1.5} aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setPending({ kind: 'owner', member: m })}>
                            <Crown aria-hidden />
                            Make owner
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setPending({ kind: 'remove', member: m })}
                          >
                            <UserMinus aria-hidden />
                            Remove from trip
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </>
                }
              />
            )
          })}
        </ListGroup>
      </section>

      <section aria-labelledby={ids.leave} className="flex flex-col gap-3">
        <SectionHeader id={ids.leave} title={isOwner ? (alone ? 'Delete' : 'Leave or delete') : 'Leave'} />
        <ListGroup>
          {!isOwner && (
            <ListRow asChild icon={LogOut} title="Leave trip" meta="You can join again with the current invite link">
              <button
                type="button"
                disabled={!online}
                onClick={() => setPending({ kind: 'leave' })}
                className="disabled:opacity-50"
              />
            </ListRow>
          )}
          {isOwner && !alone && (
            <ListRow
              icon={Crown}
              title="Hand over ownership to leave"
              meta="Make someone else the owner in Members above, then you can leave."
            />
          )}
          {isOwner && (
            <ListRow
              asChild
              icon={Trash2}
              title={<span className="text-destructive">Delete trip</span>}
              meta="Removes the trip and everything in it, for everyone"
            >
              <button
                type="button"
                disabled={!online}
                onClick={() => setPending({ kind: 'delete' })}
                className="disabled:opacity-50"
              />
            </ListRow>
          )}
        </ListGroup>
      </section>

      <CoverSheet trip={trip} open={coverOpen} onOpenChange={setCoverOpen} />

      <TripFormSheet
        mode="edit"
        open={editing}
        onOpenChange={setEditing}
        trip={{
          name: trip.name,
          destinations: trip.destinations,
          startDay: trip.startDay,
          endDay: trip.endDay,
          cover: trip.cover,
        }}
        currency={trip.currency as Currency}
        others={otherTrips}
        onUpdate={async (patch) => {
          await update.mutateAsync(patch)
          toast('Trip updated')
        }}
      />
      <TripInviteSheet trip={trip} open={inviting} onOpenChange={setInviting} />

      <ConfirmDialog
        open={pending?.kind === 'owner'}
        onOpenChange={close}
        title={pending?.kind === 'owner' ? `Make ${pending.member.name} the owner?` : ''}
        body="They can then delete the trip, remove people and reset the invite link. You become an editor."
        confirmLabel="Make owner"
        onConfirm={() => {
          if (pending?.kind !== 'owner') return
          void run(() => handOver.mutateAsync(pending.member.userId), `${pending.member.name} is now the owner`)
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'remove'}
        onOpenChange={close}
        destructive
        title={pending?.kind === 'remove' ? `Remove ${pending.member.name} from the trip?` : ''}
        body="They lose access right away. The invite link is reset too, so the old one stops working."
        confirmLabel="Remove"
        onConfirm={() => {
          if (pending?.kind !== 'remove') return
          void run(() => remove.mutateAsync(pending.member.userId), `${pending.member.name} was removed`)
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'leave'}
        onOpenChange={close}
        destructive
        title="Leave this trip?"
        body="You lose access to its plan and tickets. To come back, someone in the trip sends you the invite link."
        confirmLabel="Leave trip"
        onConfirm={() => void leaveTrip()}
      />
      <DeleteTripDialog
        open={pending?.kind === 'delete'}
        onOpenChange={close}
        tripName={trip.name}
        onDelete={deleteTrip}
      />
    </>
  )
}
