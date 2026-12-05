import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { monthCells, monthTitle, pickDay, shiftMonth, type DayRange } from '@/lib/date-range'
import { cn } from '@/lib/utils'
import { daysBetween, formatDayRange, todayIst } from '../../shared/time'

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/**
 * Pick a trip's start and end on one month at a time: tap the first day, then
 * the last. The days between are shaded, and a line under it says what you
 * have picked.
 */
export function DateRangeCalendar({ value, onChange }: { value: DayRange; onChange: (range: DayRange) => void }) {
  const today = todayIst()
  const [month, setMonth] = React.useState(() => (value.start || today).slice(0, 7))
  const { start, end } = value
  const length = start ? daysBetween(start, end || start) + 1 : 0

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Button type="button" size="icon" variant="ghost" className="size-9 text-on-cover" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
          <ChevronLeft aria-hidden />
        </Button>
        <p className="text-sm font-medium" aria-live="polite">
          {monthTitle(month)}
        </p>
        <Button type="button" size="icon" variant="ghost" className="size-9 text-on-cover" aria-label="Next month" onClick={() => setMonth((m) => shiftMonth(m, 1))}>
          <ChevronRight aria-hidden />
        </Button>
      </div>

      <div className="grid grid-cols-7 text-center">
        {WEEKDAYS.map((d) => (
          <span key={d} aria-hidden className="py-1 text-[0.6875rem] text-on-cover/50">
            {d}
          </span>
        ))}
        {monthCells(month).map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />
          const isStart = day === start
          const isEnd = day === end
          const between = !!end && day > start && day < end
          const edge = isStart || isEnd
          return (
            <div
              key={day}
              className={cn(
                'flex justify-center py-0.5',
                // A soft band joins the two ends.
                between && 'bg-on-cover/15',
                isStart && !!end && end !== start && 'bg-linear-to-r from-transparent from-50% to-on-cover/15 to-50%',
                isEnd && end !== start && 'bg-linear-to-l from-transparent from-50% to-on-cover/15 to-50%',
              )}
            >
              <button
                type="button"
                aria-pressed={edge || between}
                aria-label={`${formatDayRange(day, day)}${isStart ? ', start' : isEnd ? ', end' : ''}`}
                onClick={() => onChange(pickDay(value, day))}
                className={cn(
                  'grid size-8 place-items-center rounded-full text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-ring',
                  edge ? 'bg-on-cover font-semibold text-scrim' : 'hover:bg-on-cover/15',
                  !edge && day === today && 'border border-on-cover/50',
                  !edge && !between && day < today && 'text-on-cover/45',
                )}
              >
                {Number(day.slice(8))}
              </button>
            </div>
          )
        })}
      </div>

      <p className="min-h-5 text-center text-xs text-on-cover/70" aria-live="polite">
        {!start
          ? 'Tap the first day of your trip'
          : !end
            ? `${formatDayRange(start, start)} · now tap the last day`
            : `${formatDayRange(start, end)} · ${length} ${length === 1 ? 'day' : 'days'}`}
      </p>
    </div>
  )
}
