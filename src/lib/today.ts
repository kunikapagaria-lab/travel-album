import { mapsHref } from '../../shared/place.js'
import type { BookingView, ContactView, ItemView, TripView } from '../../shared/schema/index.js'
import { isBookingPast, isItemDone, nextStartAfter, todayIst, tripStage, type Stage } from '../../shared/time.js'
import { compareBookings } from './booking-rules.js'
import { groupContacts } from './contact-rules.js'
import { bookingPlanRows, layoutPlan, timedRows, type BookingPlanRow, type PlanDay } from './plan.js'

/**
 * The Today tab's model (spec 0010): worked out on the phone from the cached
 * trip, items, bookings and contacts, never stored. Every value here is
 * derived from `now` and those lists (spec 0010, Value sourcing).
 */

export type TodayEntry =
  | {
      kind: 'item'
      key: string
      item: ItemView
      at: string | null
      part: { n: number; of: number } | null
      continuing: boolean
    }
  | { kind: 'booking'; key: string; row: BookingPlanRow; at: string | null; continuing: boolean }

export interface TodayRow {
  entry: TodayEntry
  day: string
  done: boolean
  /** Started and not done yet (AC-7). */
  now: boolean
  /** Items only: what the clock alone says, for the check toggle (AC-9). */
  clockDone: boolean
}

export interface TodayDay {
  day: string
  number: number
  rows: TodayRow[]
}

export interface TodayModel {
  today: string
  stage: Stage
  /** The stage comes from a hand set override, so Undo applies (AC-2). */
  handSet: boolean
  /** The day the timeline shows: today while live, Day 1 when live early (AC-14). */
  shownDay: TodayDay | null
  liveEarly: boolean
  days: TodayDay[]
  nextUp: TodayRow | null
  /** Next up is on a later day than the shown day (AC-6). */
  rolled: boolean
  /** The next timed entry after a Next up that is already "Now" (AC-5). */
  then: TodayRow | null
  ticket: BookingView | null
  contact: ContactView | null
  directions: string | null
}

export interface TodayInput {
  trip: Pick<TripView, 'startDay' | 'endDay' | 'stageOverride'>
  items: readonly ItemView[]
  bookings: readonly BookingView[]
  contacts: readonly ContactView[]
  userId: string
  now: Date
}

const before = (iso: string, now: Date) => Date.parse(iso) <= now.getTime()

/**
 * A booking row's done state: the clock only (spec 0002). A booking on one
 * row follows isBookingPast; a row of a multi day booking is done once its own
 * moment passes (else once its day is over), so a check in row is not "Now"
 * for the whole stay.
 */
function bookingRowState(
  row: BookingPlanRow,
  rowCount: number,
  today: string,
  now: Date,
): { done: boolean; now: boolean } {
  const past = isBookingPast(row.booking, now)
  if (rowCount === 1) return { done: past, now: !past && row.at !== null && before(row.at, now) }
  if (row.at) return { done: past || before(row.at, now), now: false }
  return { done: past || row.day < today, now: false }
}

/** Every row of one Plan day, in the Plan's order (AC-7). */
function rowsOf(
  d: PlanDay,
  done: { item: (item: ItemView) => boolean; clock: (item: ItemView) => boolean },
  today: string,
  now: Date,
): TodayRow[] {
  const rowCount = new Map<string, number>()
  const count = (b: BookingView) => rowCount.get(b.id) ?? rowCount.set(b.id, bookingPlanRows(b).length).get(b.id)!
  const item = (it: ItemView, part: { n: number; of: number } | null): TodayRow => {
    const isDone = done.item(it)
    return {
      entry: {
        kind: 'item',
        key: part ? `${it.id}-${part.n}` : it.id,
        item: it,
        at: part ? null : it.startAt,
        part,
        continuing: part !== null,
      },
      day: d.day,
      done: isDone,
      now: !part && !isDone && it.startAt !== null && before(it.startAt, now),
      clockDone: done.clock(it),
    }
  }
  const booking = (row: BookingPlanRow): TodayRow => {
    const state = bookingRowState(row, count(row.booking), today, now)
    return {
      entry: { kind: 'booking', key: `${row.booking.id}-${row.day}`, row, at: row.at, continuing: row.continuing },
      day: d.day,
      done: state.done,
      now: state.now,
      clockDone: state.done,
    }
  }
  return [
    ...d.continuing.filter((e) => e.part !== null).map((e) => item(e.item, e.part)),
    ...d.continuingBookings.map(booking),
    ...timedRows(d).map((r) => (r.kind === 'item' ? item(r.item, null) : booking(r.row))),
    ...d.untimed.map((it) => item(it, null)),
    ...d.untimedBookings.map(booking),
  ]
}

const isCandidate = (r: TodayRow) => !r.entry.continuing && !r.done

/**
 * The item done rule over a laid out plan (spec 0010, AC-8): each item's
 * "next later timed start" comes from its own start day's timed rows.
 * `clock` ignores the hand mark (for the toggle, AC-9).
 */
export function itemDoneRule(days: readonly PlanDay[], now: Date) {
  const startsByDay = new Map(
    days.map((d) => [d.day, timedRows(d).map((r) => (r.kind === 'item' ? r.item.startAt! : r.row.at!))]),
  )
  const nextStartOf = (it: ItemView) =>
    it.startAt && it.startDay ? nextStartAfter(startsByDay.get(it.startDay) ?? [], it.startAt) : null
  return {
    done: (it: ItemView) => isItemDone(it, now, nextStartOf(it)),
    clock: (it: ItemView) => isItemDone({ ...it, doneOverride: null }, now, nextStartOf(it)),
  }
}

export function deriveToday({ trip, items, bookings, contacts, userId, now }: TodayInput): TodayModel {
  const today = todayIst(now)
  const stage = tripStage(trip, now)
  const handSet = trip.stageOverride !== null && tripStage({ ...trip, stageOverride: null }, now) !== stage
  const layout = layoutPlan(trip, items, bookings)

  const rule = itemDoneRule(layout.days, now)
  const days: TodayDay[] = layout.days.map((d) => ({
    day: d.day,
    number: d.number,
    rows: rowsOf(d, { item: rule.done, clock: rule.clock }, today, now),
  }))

  const liveEarly = stage === 'live' && today < trip.startDay
  const shownIndex = stage !== 'live' ? -1 : liveEarly ? 0 : days.findIndex((d) => d.day === today)
  const shownDay = shownIndex >= 0 ? days[shownIndex]! : null

  // Next up: the first open entry from the shown day on, rolling to later days (AC-5, AC-6).
  const ahead = shownIndex >= 0 ? days.slice(shownIndex).flatMap((d) => d.rows) : []
  const nextIndex = ahead.findIndex(isCandidate)
  const nextUp = nextIndex >= 0 ? ahead[nextIndex]! : null
  const rolled = nextUp !== null && shownDay !== null && nextUp.day !== shownDay.day
  const then =
    nextUp?.now === true
      ? (ahead
          .slice(nextIndex + 1)
          .find((r) => isCandidate(r) && !r.now && r.entry.at !== null && r.entry.at > nextUp.entry.at!) ?? null)
      : null

  // Your next ticket (spec 0002): earliest booking you travel on that is not past (AC-10).
  const ticket =
    bookings.filter((b) => b.travellerIds.includes(userId) && !isBookingPast(b, now)).sort(compareBookings)[0] ?? null

  // A contact linked to Next up, else to the shown day; first in Contacts order (AC-11).
  const nextId = nextUp ? (nextUp.entry.kind === 'item' ? nextUp.entry.item.id : nextUp.entry.row.booking.id) : null
  const linkedToNext = nextId
    ? contacts.filter((c) => (c.link?.kind === 'item' || c.link?.kind === 'booking') && c.link.id === nextId)
    : []
  const linkedToDay = shownDay ? contacts.filter((c) => c.link?.kind === 'day' && c.link.day === shownDay.day) : []
  const contact = groupContacts(linkedToNext.length > 0 ? linkedToNext : linkedToDay)[0]?.contacts[0] ?? null

  // Directions to Next up's place: an item's place, a booking's from place (AC-12).
  const place = nextUp ? (nextUp.entry.kind === 'item' ? nextUp.entry.item.place : nextUp.entry.row.booking.from) : null
  const directions = place ? mapsHref(place) : null

  return { today, stage, handSet, shownDay, liveEarly, days, nextUp, rolled, then, ticket, contact, directions }
}

/**
 * The override a tap on the check sends (AC-9): the wanted state, or null
 * when the clock already says so, so the clock takes over again.
 */
export function nextDoneOverride(row: Pick<TodayRow, 'done' | 'clockDone'>): 'done' | 'not_done' | null {
  const want = !row.done
  if (want === row.clockDone) return null
  return want ? 'done' : 'not_done'
}
