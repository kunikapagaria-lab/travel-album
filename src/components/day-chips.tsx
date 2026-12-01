import * as React from 'react'
import { cn } from '@/lib/utils'

export interface DayChip {
  /** A day, or null for Not scheduled. */
  day: string | null
  /** "Fri 12" */
  label: string
  /** "Day 1" for screen readers and the second line. */
  sub: string
  isToday?: boolean
}

type DayChipsProps = {
  chips: readonly DayChip[]
  /** The day whose section is in view (null = Not scheduled). */
  active: string | null | undefined
  onJump: (day: string | null) => void
  className?: string
}

/**
 * A sticky row of day chips that jump to a day (spec 0006, AC-1). The day in
 * view is teal and scrolled into the row; today carries a "Today" line.
 */
export function DayChips({ chips, active, onJump, className }: DayChipsProps) {
  const rowRef = React.useRef<HTMLUListElement>(null)

  // Keep the active chip visible in the row as the page scrolls.
  React.useEffect(() => {
    const el = rowRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  return (
    <nav
      aria-label="Jump to a day"
      className={cn(
        'sticky top-0 z-20 mx-bleed bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm',
        className,
      )}
    >
      <ul ref={rowRef} className="flex gap-2 overflow-x-auto px-gutter py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {chips.map((c) => {
          const on = c.day === active
          return (
            <li key={c.day ?? 'none'} className="shrink-0">
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                onClick={() => onJump(c.day)}
                className={cn(
                  'press flex h-11 min-w-16 flex-col items-center justify-center rounded-full border px-3 leading-none',
                  'transition-colors duration-(--duration-fast)',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card text-foreground hover:bg-muted',
                )}
              >
                <span className="text-body-sm font-semibold whitespace-nowrap">{c.label}</span>
                <span className={cn('pt-0.5 text-label whitespace-nowrap', on ? 'text-primary-foreground' : 'text-muted-foreground')}>
                  {c.isToday ? 'Today' : c.sub}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
