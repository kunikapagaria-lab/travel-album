import { Link, type LinkOptions, useRouterState } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import * as React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useKeyboardOpen } from '@/lib/hooks'
import { cn } from '@/lib/utils'

export type PillNavItem = LinkOptions & {
  label: string
  icon: LucideIcon
}

type PillNavProps = {
  /** The six trip tabs: router links from `tripTabs`. */
  items: readonly PillNavItem[]
  /** Accessible name for the bar. */
  label?: string
  className?: string
}

/**
 * The floating trip bar, bottom center above the home indicator. The active
 * item is a clear glass pill with its label; the others show their icon only (label
 * for screen readers and as a tooltip). The highlight slides between items.
 * Hides while the phone keyboard is open, so it never covers an input.
 * From 1024px it is gone (display none: not focusable, not announced) and the
 * sidebar shows the same tabs (spec 0018, AC-13).
 */
export function PillNav({ items, label = 'Trip', className }: PillNavProps) {
  const keyboardOpen = useKeyboardOpen()
  const barRef = React.useRef<HTMLDivElement>(null)
  const [highlight, setHighlight] = React.useState<{ left: number; width: number } | null>(null)
  const locationKey = useRouterState({ select: (s) => s.location.href })
  // The highlight appears in place the first time and only slides after that.
  const [slides, setSlides] = React.useState(false)
  React.useEffect(() => {
    if (!highlight || slides) return
    const frame = requestAnimationFrame(() => setSlides(true))
    return () => cancelAnimationFrame(frame)
  }, [highlight, slides])

  // The first time, measured before the first paint, so the highlight is there with the bar and does not pop in after it.
  React.useLayoutEffect(() => {
    const active = barRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (active) setHighlight({ left: active.offsetLeft, width: active.offsetWidth })
  }, [])

  // Measure the active item against the bar after every navigation and on resize.
  React.useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const measure = () => {
      const active = bar.querySelector<HTMLElement>('[aria-current="page"]')
      if (!active) return setHighlight(null)
      setHighlight({ left: active.offsetLeft, width: active.offsetWidth })
    }
    // Read after the screen is drawn, not during the change: reading the size now would force the whole page to lay out first.
    const frame = requestAnimationFrame(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(bar)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
    }
  }, [locationKey, items])

  return (
    <nav
      data-slot="trip-bar"
      aria-label={label}
      className={cn(
        'fixed bottom-[calc(var(--pill-nav-gap)+env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 lg:hidden',
        'screen-fade transition-opacity duration-(--duration-base)',
        keyboardOpen && 'pointer-events-none invisible opacity-0',
        className,
      )}
    >
      <div
        ref={barRef}
        className="relative flex h-(--pill-nav-height) items-center rounded-full border bg-popover p-1.5 shadow-float"
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-1.5 bottom-1.5 left-0 rounded-full border border-foreground/20 bg-foreground/15 shadow-float',
            slides && 'transition-[transform,width] duration-(--duration-base) ease-out',
            !highlight && 'opacity-0',
          )}
          style={highlight ? { width: highlight.width, transform: `translateX(${highlight.left}px)` } : undefined}
        />
        <ul className="relative flex items-center gap-0.5 sm:gap-1">
          {items.map(({ label: itemLabel, icon: Icon, ...link }) => (
            <li key={itemLabel}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    {...(link as LinkOptions)}
                    resetScroll={false}
                    className="group flex h-11 min-w-11 items-center justify-center gap-2 rounded-full text-foreground transition-colors duration-(--duration-fast) hover:bg-muted/70 aria-[current=page]:pr-4 aria-[current=page]:pl-3 aria-[current=page]:text-foreground aria-[current=page]:hover:bg-transparent"
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={isActive ? 'size-5' : 'size-6'}
                          strokeWidth={isActive ? 1.75 : 1.5}
                          aria-hidden
                        />
                        <span className={isActive ? 'text-body font-semibold' : 'sr-only'}>{itemLabel}</span>
                      </>
                    )}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="top">{itemLabel}</TooltipContent>
              </Tooltip>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
