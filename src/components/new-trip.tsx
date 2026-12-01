import { useNavigate } from '@tanstack/react-router'
import { Luggage, Plus } from 'lucide-react'
import * as React from 'react'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'

/**
 * Starts a new trip from anywhere ("+ New trip" on the opening screen, the
 * carousel and the grid): the destination wheel at /trips/new (spec 0008).
 * Returns the action, plus an element slot kept for callers' layouts.
 */
export function useNewTrip(): [start: () => void, element: React.ReactNode] {
  const navigate = useNavigate()
  return [() => void navigate({ to: '/trips/new' }), null]
}

/** The empty state for the carousel and the grid (spec 0008, AC-9). */
export function NoTrips({ onNewTrip }: { onNewTrip: () => void }) {
  return (
    <EmptyState
      icon={Luggage}
      title="No trips yet"
      description="Pick a place, set the dates, then send your friends one link to plan it together."
      action={
        <Button onClick={onNewTrip}>
          <Plus aria-hidden />
          Plan a trip
        </Button>
      }
      className="rounded-xl bg-card py-16 shadow-card"
    />
  )
}
