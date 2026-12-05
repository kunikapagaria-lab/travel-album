import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import * as React from 'react'
import { ON_COVER_CONTROL } from '@/components/hero'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { gridOrder, matchesTrip } from '@/lib/trip-home'
import { tripsQuery } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { formatDayRange } from '../../shared/time'

/**
 * The magnifier in the top bar: opens a small glass panel to find one of your
 * trips by name or place, and jumps straight to it. Reads the trips already
 * saved on the phone, so it works offline.
 */
export function TripSearchButton({
  onCover = false,
  glass = false,
  onPick,
  trips: only,
}: {
  onCover?: boolean
  glass?: boolean
  /** Called with the trip's id instead of opening it (the albums wheel turns to it). */
  onPick?: (tripId: string) => void
  /** Limit the search to these trips (the ones that have an album). */
  trips?: ReadonlySet<string>
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const trips = useQuery(tripsQuery)
  const found = React.useMemo(() => {
    const all = trips.data ? gridOrder(trips.data) : []
    return all.filter((t) => (!only || only.has(t.id)) && matchesTrip(t, query))
  }, [trips.data, query, only])

  return (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Search trips"
        className={cn(onCover && ON_COVER_CONTROL, glass && 'border border-on-cover/25 bg-popover/50 text-foreground shadow-float backdrop-blur-xl hover:bg-popover/70')}
        onClick={() => setOpen(true)}
      >
        <Search strokeWidth={1.5} aria-hidden />
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setQuery('')
        }}
      >
        <DialogContent aria-describedby={undefined} className="max-w-110">
          <DialogHeader>
            <DialogTitle>Find a trip</DialogTitle>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3 pt-2 pb-6">
            <Input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Trip name or place"
              aria-label="Trip name or place"
            />
            <ul className="flex max-h-72 flex-col overflow-y-auto" aria-label="Matching trips">
              {found.map((t) => (
                <li key={t.id}>
                  <Link
                    to="/trips/$tripId"
                    params={{ tripId: t.id }}
                    onClick={(e) => {
                      if (onPick) {
                        e.preventDefault()
                        onPick(t.id)
                      }
                      setOpen(false)
                    }}
                    className="press flex min-h-12 flex-col justify-center rounded-lg px-2 hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="truncate text-body font-medium">{t.name}</span>
                    <span className="truncate text-body-sm text-muted-foreground">{formatDayRange(t.startDay, t.endDay)}</span>
                  </Link>
                </li>
              ))}
              {found.length === 0 && <li className="px-2 py-4 text-body text-muted-foreground">No trip matches</li>}
            </ul>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  )
}
