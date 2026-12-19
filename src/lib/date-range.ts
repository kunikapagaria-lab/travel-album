import { LIMITS } from '../../shared/limits.js'
import { daysBetween } from '../../shared/time.js'

/** The pure rules of the new trip calendar. Days are 'YYYY-MM-DD', months 'YYYY-MM'. */

export interface DayRange {
  start: string
  end: string
}

/**
 * What a tap on `day` does. The first tap sets the start, the second the end.
 * A tap before the start, after a finished range, or too far away to be one
 * trip begins again from that day.
 */
export function pickDay(range: DayRange, day: string): DayRange {
  const { start, end } = range
  if (!start || end || day < start || daysBetween(start, day) + 1 > LIMITS.tripDays) return { start: day, end: '' }
  return { start, end: day }
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/** A month as calendar cells, weeks starting Monday: null for the blanks before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ]
}

export function monthTitle(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
