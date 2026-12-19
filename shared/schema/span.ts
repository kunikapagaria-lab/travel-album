import type { z } from 'zod'
import { istDayOf } from '../time.js'

interface Span {
  startDay: string | null
  endDay: string | null
  startAt: string | null
  endAt: string | null
}

/**
 * Day and time rules shared by items and bookings (spec 0002, key invariants):
 * endDay is null or after startDay; startAt sits on startDay in India time;
 * endAt needs startAt, is not before it, and sits on endDay (or startDay).
 */
export function checkSpan(s: Span, ctx: z.RefinementCtx): void {
  if (s.startDay === null) {
    for (const key of ['endDay', 'startAt', 'endAt'] as const) {
      if (s[key] !== null) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'must be empty when there is no start day' })
      }
    }
    return
  }
  if (s.endDay !== null && s.endDay <= s.startDay) {
    ctx.addIssue({ code: 'custom', path: ['endDay'], message: 'must be after the start day (leave empty for one day)' })
  }
  if (s.startAt !== null && istDayOf(s.startAt) !== s.startDay) {
    ctx.addIssue({ code: 'custom', path: ['startAt'], message: 'must fall on the start day (India time)' })
  }
  if (s.endAt !== null) {
    if (s.startAt === null) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'needs a start time' })
    } else if (s.endAt < s.startAt) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'must not be before the start time' })
    }
    if (istDayOf(s.endAt) !== (s.endDay ?? s.startDay)) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'must fall on the end day (India time)' })
    }
  }
}

/** Is a span inside the trip dates (Not scheduled counts as inside). */
export function spanInsideTrip(
  s: Pick<Span, 'startDay' | 'endDay'>,
  trip: { startDay: string; endDay: string },
): boolean {
  if (s.startDay === null) return true
  const last = s.endDay ?? s.startDay
  return s.startDay >= trip.startDay && last <= trip.endDay
}
