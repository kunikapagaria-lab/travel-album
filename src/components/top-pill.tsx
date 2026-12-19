import { Link } from '@tanstack/react-router'
import * as React from 'react'
import { AccountMenu } from '@/components/account-menu'
import { NewTripButton } from '@/components/new-trip-button'
import { TripSearchButton } from '@/components/trip-search'
import { cn } from '@/lib/utils'

const SIDE =
  'press inline-flex h-10 items-center justify-center rounded-full px-4 text-body font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

/**
 * The top bar of Trips, All trips and Albums as one glass pill: the Trips |
 * Albums switch on the left (two links, the current one filled and marked
 * `aria-current="page"`), then search, new trip and your profile. `extras`
 * are the page's own buttons and sit before search.
 */
export function TopPill({
  current,
  extras,
  className,
}: {
  current: 'trips' | 'albums'
  extras?: React.ReactNode
  className?: string
}) {
  const side = (on: boolean) =>
    cn(SIDE, on ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-foreground/10')
  return (
    <nav
      aria-label="Trips, albums and your account"
      className={cn(
        'flex w-full max-w-full items-center gap-0.5 self-start rounded-full border bg-popover p-1.5 shadow-float sm:w-auto sm:gap-1',
        className,
      )}
    >
      <Link to="/trips" aria-current={current === 'trips' ? 'page' : undefined} className={side(current === 'trips')}>
        Trips
      </Link>
      <Link
        to="/albums"
        search={{}}
        aria-current={current === 'albums' ? 'page' : undefined}
        className={side(current === 'albums')}
      >
        Albums
      </Link>
      <span aria-hidden className="mx-1 h-6 w-px bg-border" />
      <div className="ml-auto flex items-center gap-0.5 sm:ml-0 sm:gap-1">
        {extras}
        <TripSearchButton />
        <span className="group-data-[sidebar=on]/app:lg:hidden">
          <NewTripButton />
        </span>
        <AccountMenu />
      </div>
    </nav>
  )
}
