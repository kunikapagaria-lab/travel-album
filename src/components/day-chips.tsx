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
 * A calendar strip, just words on the page, that jumps to a day (spec 0006, AC-1): a small
 * weekday over the date, nothing else. The day in view has only a plain underline
 * and is scrolled into the row; today has a faint dash. The day number stays in the
 * screen reader label.
 */
export function DayChips({ chips, active, onJump, className }: DayChipsProps) {
  const rowRef = React.useRef<HTMLUListElement>(null)

  // Keep the active chip visible in the row as the page scrolls.
  React.useEffect(() => {
    const el = rowRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  return (
    <nav aria-label="Jump to a day" className={cn('mx-page-bleed', className)}>
      <ul
        ref={rowRef}
        className="flex justify-start gap-4 overflow-x-auto px-page py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {chips.map((c) => {
          const on = c.day === active
          // "Fri 12" shows as a small weekday over a big date; anything else ("Ideas") as one word over its count.
          const [top, big] = c.day === null ? [c.label, c.sub] : c.label.split(' ')
          return (
            <li key={c.day ?? 'none'} className="shrink-0">
              <button
                type="button"
                aria-current={on ? 'true' : undefined}
                aria-label={c.day === null ? `${c.label}, ${c.sub}` : `${c.label}, ${c.isToday ? 'Today' : c.sub}`}
                onClick={() => onJump(c.day)}
                className={cn(
                  'relative flex min-h-16 min-w-12 flex-col items-center justify-center gap-2 rounded-sm px-1 pb-3 leading-none',
                  'transition-colors duration-(--duration-fast)',
                  on ? 'text-foreground' : 'text-foreground/70 hover:text-foreground',
                )}
              >
                <span className={cn('text-label whitespace-nowrap', on ? 'text-foreground' : 'text-muted-foreground')}>
                  {top}
                </span>
                <span className="text-xl font-semibold tabular-nums">{big}</span>
                {/* A short dash marks the day in view; today without it gets a faint one. */}
                <span
                  aria-hidden
                  className={cn(
                    'absolute bottom-0.5 h-0.5 w-5 rounded-full transition-colors',
                    on ? 'bg-foreground' : c.isToday ? 'bg-foreground/35' : 'bg-transparent',
                  )}
                />
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
