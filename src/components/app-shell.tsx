import * as React from 'react'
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
  className?: string
  children: React.ReactNode
}

const TOAST_ABOVE_NAV = 'calc(var(--pill-nav-height) + var(--pill-nav-gap) + 12px + env(safe-area-inset-bottom))'
const TOAST_DEFAULT = 'calc(16px + env(safe-area-inset-bottom))'

/**
 * Page wrapper: full width content between growing gutters, safe areas, and
 * bottom clearance for the pill bar. Also lifts toasts above the pill bar.
 */
export function AppShell({ header, nav, statusStrip = true, className, children }: AppShellProps) {
  const hasNav = !!nav
  React.useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--toast-offset', hasNav ? TOAST_ABOVE_NAV : TOAST_DEFAULT)
    return () => root.style.setProperty('--toast-offset', TOAST_DEFAULT)
  }, [hasNav])

  return (
    <div className="flex min-h-dvh flex-col">
      {statusStrip && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-foreground dark:hidden"
        />
      )}
      {header}
      <main
        id="main"
        className={cn(
          'flex flex-1 flex-col gap-8 px-gutter',
          hasNav ? 'pb-pill-nav' : 'pb-[calc(2.5rem+env(safe-area-inset-bottom))]',
          className,
        )}
      >
        {children}
      </main>
      {nav}
    </div>
  )
}
