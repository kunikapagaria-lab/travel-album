import * as React from 'react'
import { useMediaQuery } from '@/lib/hooks'
import { cn } from '@/lib/utils'

type AppShellProps = {
  /** PageHeader or Hero. Runs full width; it applies its own gutters. */
  header?: React.ReactNode
  /** The trip PillNav, when this screen is inside a trip. Adds bottom clearance. */
  nav?: React.ReactNode
  /**
   * Paint a near black strip under the iPhone status bar in the light theme, so
   * the white clock and battery stay readable. Turn off under a cover header.
   */
  statusStrip?: boolean
  /** A wider column (up to 72rem) for Trips, All trips and Albums. */
  wide?: boolean
  className?: string
  children: React.ReactNode
}

const TOAST_ABOVE_NAV = 'calc(var(--pill-nav-height) + var(--pill-nav-gap) + 12px + env(safe-area-inset-bottom))'
const TOAST_DEFAULT = 'calc(16px + env(safe-area-inset-bottom))'

/**
 * Page wrapper: full width content between growing gutters, safe areas, and
 * bottom clearance for the pill bar. Also lifts toasts above the pill bar.
 */
export function AppShell({ header, nav, statusStrip = true, wide = false, className, children }: AppShellProps) {
  // From 1024px the sidebar replaces the pill bar, so nothing needs clearing (spec 0018, AC-17).
  const laptop = useMediaQuery('(min-width: 1024px)')
  const hasNav = !!nav && !laptop
  React.useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--toast-offset', hasNav ? TOAST_ABOVE_NAV : TOAST_DEFAULT)
    return () => root.style.setProperty('--toast-offset', TOAST_DEFAULT)
  }, [hasNav])

  return (
    <div className={cn('flex min-h-dvh flex-col', wide && 'page-wide')}>
      {statusStrip && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-foreground lg:hidden dark:hidden"
        />
      )}
      {header}
      <main
        id="main"
        className={cn(
          'flex flex-1 flex-col gap-8 px-page',
          nav
            ? 'pb-pill-nav lg:pb-[calc(2.5rem+env(safe-area-inset-bottom))]'
            : 'pb-[calc(2.5rem+env(safe-area-inset-bottom))]',
          className,
        )}
      >
        {children}
      </main>
      {nav}
    </div>
  )
}
