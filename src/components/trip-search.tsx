import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Search, X } from 'lucide-react'
import * as React from 'react'
import { ON_COVER_CONTROL } from '@/components/hero'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { gridOrder, matchesTrip } from '@/lib/trip-home'
import { tripsQuery } from '@/lib/trips'
import { cn } from '@/lib/utils'
import type { TripCard } from '../../shared/schema/trip-api'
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
        className={cn(
          onCover && ON_COVER_CONTROL,
          glass && 'border border-on-cover/25 bg-scrim/70 text-on-cover shadow-float hover:bg-scrim/85',
        )}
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
                    <span className="truncate text-body-sm text-muted-foreground">
                      {formatDayRange(t.startDay, t.endDay)}
                    </span>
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

/**
 * The Trips page search: a glass bar slides out of the magnifier as far as the
 * avatar, and the cards below follow what you type. Closing it (the cross, or
 * Escape) clears the search and draws the bar back in. `query` is null while
 * it is closed.
 */
export function InlineTripSearch({
  query,
  onChange,
  results,
}: {
  query: string | null
  onChange: (query: string | null) => void
  /** The trips that match, listed under the bar while something is typed. */
  results?: readonly TripCard[]
}) {
  const toggle = React.useRef<HTMLButtonElement>(null)
  const input = React.useRef<HTMLInputElement>(null)
  const open = query !== null

  const start = () => {
    if (!open) onChange('')
    // Focused inside the press itself, so a phone opens its keyboard.
    input.current?.focus({ preventScroll: true })
  }
  const close = () => {
    onChange(null)
    toggle.current?.focus({ preventScroll: true })
  }

  return (
    <search className="deck-search-slot">
      <div className="deck-search" data-open={open || undefined}>
        <button ref={toggle} type="button" aria-label="Search trips" aria-expanded={open} onClick={start}>
          <Search strokeWidth={1.5} aria-hidden />
        </button>
        <input
          ref={input}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          tabIndex={open ? 0 : -1}
          aria-hidden={!open}
          value={query ?? ''}
          placeholder="Trip name or place"
          aria-label="Trip name or place"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close()
            // Puts the phone keyboard away so the cards can be seen.
            else if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <button type="button" className="deck-search-close" aria-label="Close search" onClick={close}>
          <X strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      {open && !!query?.trim() && results && (
        <ul className="deck-search-results" aria-label="Matching trips">
          {results.slice(0, 6).map((t) => (
            <li key={t.id}>
              <Link to="/trips/$tripId" params={{ tripId: t.id }}>
                <span className="deck-search-name">{t.name}</span>
                <span className="deck-search-meta">
                  {[formatDayRange(t.startDay, t.endDay), ...t.destinations.map((d) => d.split(',')[0])].join(' · ')}
                </span>
              </Link>
            </li>
          ))}
          {results.length > 6 && <li className="deck-search-more">{results.length - 6} more in the cards below</li>}
          {results.length === 0 && <li className="deck-search-more">No trip matches</li>}
        </ul>
      )}
    </search>
  )
}
