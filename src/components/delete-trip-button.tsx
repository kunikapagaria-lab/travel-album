import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import * as React from 'react'
import { DeleteTripDialog } from '@/components/delete-trip-dialog'
import { ON_COVER_CONTROL } from '@/components/hero'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { useOnline } from '@/lib/hooks'
import { forgetTrip, useDeleteTrip } from '@/lib/trips'
import type { TripView } from '../../shared/schema/trip-api'

/**
 * The bin beside your profile in the trip header, for the owner only. It asks
 * you to confirm and needs a connection. The server checks the owner again.
 */
export function DeleteTripButton({ trip }: { trip: TripView }) {
  const online = useOnline()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const del = useDeleteTrip(trip.id)
  const [open, setOpen] = React.useState(false)

  const remove = async () => {
    await del.mutateAsync()
    setOpen(false)
    await navigate({ to: '/trips', replace: true })
    forgetTrip(queryClient, trip.id)
    toast('Trip deleted')
  }

  return (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Delete trip"
        title="Delete trip"
        className={ON_COVER_CONTROL}
        disabled={!online}
        onClick={() => setOpen(true)}
      >
        <Trash2 strokeWidth={1.5} aria-hidden />
      </Button>
      <DeleteTripDialog open={open} onOpenChange={setOpen} tripName={trip.name} onDelete={remove} />
    </>
  )
}
