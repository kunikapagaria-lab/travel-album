import { LIMITS } from '../../shared/limits.js'
import type { ContactLink, TripDoc } from '../../shared/schema/index.js'
import { addDays, daysBetween, shiftMoment } from '../../shared/time.js'
import { ApiError } from '../errors.js'

export type RescheduleMode = 'trim' | 'shift'

interface ItemSpan {
  _id: string
  startDay: string | null
  endDay: string | null
  startAt: string | null
  endAt: string | null
}

interface ContactRef {
  _id: string
  link: ContactLink | null
}

export interface ReschedulePlan {
  trip: { startDay: string; endDay: string; days: TripDoc['days'] }
  items: { _id: string; set: Omit<ItemSpan, '_id'> }[]
  contacts: { _id: string; link: ContactLink | null }[]
  movedToNotScheduled: number
}

/**
 * Plans a trip date change (spec 0002, AC-6). Pure: no database.
 * - shift: items, their times, day details and contact day links move by the
 *   same number of days as the start date; then the trim rules apply.
 * - trim: items starting outside the new dates become Not scheduled (all day
 *   and time fields cleared); items running past the new end end on it (endDay
 *   null when that equals the start day) and lose endAt; day details and
 *   contact day links outside the new dates are removed.
 * Bookings never move. Nothing is deleted.
 */
export function planReschedule(
  trip: Pick<TripDoc, 'startDay' | 'endDay' | 'days'>,
  items: readonly ItemSpan[],
  contacts: readonly ContactRef[],
  newStart: string,
  newEnd: string,
  mode: RescheduleMode,
): ReschedulePlan {
  if (newEnd < newStart) throw new ApiError('validation_error', 'The end date must not be before the start date')
  if (daysBetween(newStart, newEnd) + 1 > LIMITS.tripDays) {
    throw new ApiError('validation_error', `A trip can be at most ${LIMITS.tripDays} days`)
  }
  const delta = mode === 'shift' ? daysBetween(trip.startDay, newStart) : 0
  const inside = (d: string) => d >= newStart && d <= newEnd

  const days: TripDoc['days'] = {}
  for (const [d, detail] of Object.entries(trip.days)) {
    const moved = addDays(d, delta)
    if (inside(moved)) days[moved] = detail
  }

  let movedToNotScheduled = 0
  const plannedItems: ReschedulePlan['items'] = []
  for (const item of items) {
    if (item.startDay === null) continue
    let next: Omit<ItemSpan, '_id'> = {
      startDay: addDays(item.startDay, delta),
      endDay: item.endDay && addDays(item.endDay, delta),
      startAt: item.startAt && shiftMoment(item.startAt, delta),
      endAt: item.endAt && shiftMoment(item.endAt, delta),
    }
    if (!inside(next.startDay!)) {
      next = { startDay: null, endDay: null, startAt: null, endAt: null }
      movedToNotScheduled++
    } else if (next.endDay && next.endDay > newEnd) {
      next = { ...next, endDay: newEnd === next.startDay ? null : newEnd, endAt: null }
    }
    const changed = (Object.keys(next) as (keyof typeof next)[]).some((k) => next[k] !== item[k])
    if (changed) plannedItems.push({ _id: item._id, set: next })
  }

  const plannedContacts: ReschedulePlan['contacts'] = []
  for (const c of contacts) {
    if (c.link?.kind !== 'day') continue
    const moved = addDays(c.link.day, delta)
    const link: ContactLink | null = inside(moved) ? { kind: 'day', day: moved } : null
    if (link?.kind !== 'day' || link.day !== c.link.day) plannedContacts.push({ _id: c._id, link })
  }

  return {
    trip: { startDay: newStart, endDay: newEnd, days },
    items: plannedItems,
    contacts: plannedContacts,
    movedToNotScheduled,
  }
}
