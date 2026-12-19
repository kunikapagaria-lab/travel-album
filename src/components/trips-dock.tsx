import { Link } from '@tanstack/react-router'
import { House, Images } from 'lucide-react'
import { NewTripButton } from '@/components/new-trip-button'
import { useKeyboardOpen } from '@/lib/hooks'
import { cn } from '@/lib/utils'

const GLASS = 'border border-on-cover/25 bg-scrim/80 shadow-float'
const ITEM =
  'grid size-12 place-items-center rounded-full text-foreground transition-colors duration-(--duration-fast) hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=page]:bg-on-cover aria-[current=page]:text-scrim aria-[current=page]:hover:bg-on-cover'

/**
 * The bottom dock of the Trips page: a glass pill with Home (this page, marked)
 * and Albums on the left, and a round glass + on the right. Phone only: the
 * laptop sidebar carries the same links. Hidden while the keyboard is open.
 */
export function TripsDock({
  current = 'home',
  always = false,
}: {
  current?: 'home' | 'albums'
  /** Show on laptops too (full screen pages have no sidebar). */ always?: boolean
}) {
  const keyboardOpen = useKeyboardOpen()
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-[calc(var(--pill-nav-gap)+env(safe-area-inset-bottom))] z-30 flex items-end justify-between px-gutter',
        !always && 'lg:hidden',
        'screen-fade transition-opacity duration-(--duration-base)',
        keyboardOpen && 'invisible opacity-0',
      )}
    >
      <nav
        aria-label="Home and albums"
        className={cn('pointer-events-auto flex items-center gap-1 rounded-full p-1.5', GLASS)}
      >
        <Link to="/trips" aria-current={current === 'home' ? 'page' : undefined} aria-label="Home" className={ITEM}>
          <House className="size-6" strokeWidth={1.5} aria-hidden />
        </Link>
        <Link
          to="/albums"
          search={{}}
          aria-current={current === 'albums' ? 'page' : undefined}
          aria-label="Albums"
          className={ITEM}
        >
          <Images className="size-6" strokeWidth={1.5} aria-hidden />
        </Link>
      </nav>
      <div className="pointer-events-auto">
        <NewTripButton glass className="size-14" />
      </div>
    </div>
  )
}
