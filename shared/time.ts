/**
 * Time rules (specs 0001 and 0002): India time only. Days are YYYY-MM-DD,
 * exact moments are UTC ISO strings. India has no daylight saving, so the
 * offset is a fixed +05:30.
 */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The India date of an exact moment. */
export function istDayOf(iso: string): string {
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10)
}

/** Today's date in India. */
export function todayIst(now: Date = new Date()): string {
  return istDayOf(now.toISOString())
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS)
}

/** Every day from start to end, inclusive. */
export function dayRange(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * The exact moment of an India clock time on a day (spec 0006):
 * `istMoment('2026-12-20', '09:30')` is `2026-12-20T04:00:00.000Z`.
 */
export function istMoment(day: string, clock: string): string {
  return new Date(Date.parse(`${day}T${clock}:00.000Z`) - IST_OFFSET_MS).toISOString()
}

/** The India clock time `HH:mm` of an exact moment. */
export function istClockOf(iso: string): string {
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(11, 16)
}

/** Moves an exact moment by whole days. */
export function shiftMoment(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString()
}

export const STAGES = ['planning', 'live', 'completed'] as const
export type Stage = (typeof STAGES)[number]

/** Effective trip stage: the later of the hand set override and the stage computed from the dates. */
export function tripStage(
  trip: { startDay: string; endDay: string; stageOverride: Stage | null },
  now: Date = new Date(),
): Stage {
  const today = todayIst(now)
  const computed: Stage = today < trip.startDay ? 'planning' : today > trip.endDay ? 'completed' : 'live'
  if (!trip.stageOverride) return computed
  return STAGES.indexOf(trip.stageOverride) > STAGES.indexOf(computed) ? trip.stageOverride : computed
}

interface Scheduled {
  startDay: string | null
  endDay: string | null
  startAt: string | null
  endAt: string | null
}

/**
 * When a timed item without an end time stops being "Now" (spec 0010, AC-8):
 * the next later timed entry that day, else midnight India time after its last day.
 */
export function itemFallbackEnd(item: Scheduled, nextStartAt: string | null): string | null {
  if (!item.startAt || item.endAt) return item.endAt
  if (nextStartAt) return nextStartAt
  return istMoment(addDays(item.endDay ?? item.startDay ?? istDayOf(item.startAt), 1), '00:00')
}

/**
 * Is an item done (spec 0002, refined by spec 0010 AC-8): its override wins.
 * A timed item is done once its end time passes; without one, once
 * `nextStartAt` (the next later timed entry that day) or the end of its last
 * day passes. An untimed item is done once its last day is over. Not
 * scheduled items are never done by the clock.
 */
export function isItemDone(
  item: Scheduled & { doneOverride: 'done' | 'not_done' | null },
  now: Date = new Date(),
  nextStartAt: string | null = null,
): boolean {
  if (item.doneOverride) return item.doneOverride === 'done'
  const end = itemFallbackEnd(item, nextStartAt)
  if (end) return Date.parse(end) <= now.getTime()
  return isPast(item, now)
}

/** The next later start among a day's timed starts (spec 0010, AC-8). ISO strings compare in time order. */
export function nextStartAfter(starts: readonly string[], startAt: string): string | null {
  let best: string | null = null
  for (const s of starts) if (s > startAt && (best === null || s < best)) best = s
  return best
}

/**
 * Every timed start of each day, items and bookings together, the same moments
 * the Plan shows as timed rows (spec 0006, spec 0007 AC-11): an item's start on
 * its first day; a booking's start on its first day; a hotel or car rental's
 * end on its last day. Used by the done rule from `shared/` (spec 0012).
 */
export function timedStartsByDay(
  items: readonly { startDay: string | null; startAt: string | null }[],
  bookings: readonly {
    type: string
    startDay: string
    endDay: string | null
    startAt: string | null
    endAt: string | null
  }[],
): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const add = (day: string, at: string | null) => {
    if (!at) return
    const list = out.get(day) ?? []
    list.push(at)
    out.set(day, list)
  }
  for (const it of items) if (it.startDay) add(it.startDay, it.startAt)
  for (const b of bookings) {
    add(b.startDay, b.startAt)
    if (b.endDay && (b.type === 'hotel' || b.type === 'car_rental')) add(b.endDay, b.endAt)
  }
  return out
}

/** Is a booking past: its end (or start) moment, or without times its last day, is before now. */
export function isBookingPast(booking: Scheduled, now: Date = new Date()): boolean {
  return isPast(booking, now)
}

function isPast(s: Scheduled, now: Date): boolean {
  const moment = s.endAt ?? s.startAt
  if (moment) return Date.parse(moment) < now.getTime()
  const lastDay = s.endDay ?? s.startDay
  return lastDay !== null && lastDay < todayIst(now)
}

export interface TimelineEntry {
  _id: string
  kind: 'item' | 'booking'
  startAt: string | null
  sortKey?: string
}

/**
 * Timeline order within a day: timed entries by startAt; untimed after them,
 * items by sortKey, then bookings; ties broken by _id.
 */
export function compareTimeline(a: TimelineEntry, b: TimelineEntry): number {
  const rank = (e: TimelineEntry) => (e.startAt ? 0 : e.kind === 'item' ? 1 : 2)
  const ra = rank(a)
  const rb = rank(b)
  if (ra !== rb) return ra - rb
  if (ra === 0 && a.startAt !== b.startAt) return a.startAt! < b.startAt! ? -1 : 1
  if (ra === 1 && a.sortKey !== b.sortKey) return (a.sortKey ?? '') < (b.sortKey ?? '') ? -1 : 1
  return a._id < b._id ? -1 : a._id > b._id ? 1 : 0
}

/* Display formatting (spec 0003). India time, English, no extra dependency. */

const TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const DAY_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

/** "14:05", the India time of an exact moment. */
export function formatTimeIst(iso: string): string {
  return TIME_FMT.format(new Date(iso))
}

/** "Tue 4 Mar" for a YYYY-MM-DD day. Parsed at noon UTC so it never shifts by a day. */
export function formatDayLabel(day: string): string {
  return DAY_FMT.format(new Date(`${day}T12:00:00Z`)).replace(',', '')
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

/**
 * Countdown text: "now", "in 45m", "in 2h 15m", "in 3 days", "started 20m ago",
 * "started 2h ago", "started 3 days ago". Always rounded down to whole units.
 */
export function formatRelative(targetIso: string, now: Date = new Date()): string {
  const diff = Date.parse(targetIso) - now.getTime()
  const abs = Math.abs(diff)
  if (abs < MINUTE_MS) return 'now'
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  if (diff > 0) {
    if (diff < HOUR_MS) return `in ${Math.floor(diff / MINUTE_MS)}m`
    if (diff < DAY_MS) {
      const h = Math.floor(diff / HOUR_MS)
      const m = Math.floor((diff % HOUR_MS) / MINUTE_MS)
      return m === 0 ? `in ${h}h` : `in ${h}h ${m}m`
    }
    return `in ${days(Math.floor(diff / DAY_MS))}`
  }
  if (abs < HOUR_MS) return `started ${Math.floor(abs / MINUTE_MS)}m ago`
  if (abs < DAY_MS) return `started ${Math.floor(abs / HOUR_MS)}h ago`
  return `started ${days(Math.floor(abs / DAY_MS))} ago`
}

const DAY_MONTH_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })

const yearOf = (day: string) => day.slice(0, 4)

/**
 * "Wed 4 Mar to Mon 9 Mar" (spec 0005). Both ends get the year when either is
 * not in the current year (India time). A one day trip shows one day.
 */
export function formatDayRange(startDay: string, endDay: string, today: string = todayIst()): string {
  const withYear = yearOf(startDay) !== yearOf(today) || yearOf(endDay) !== yearOf(today)
  const label = (d: string) => (withYear ? `${formatDayLabel(d)} ${yearOf(d)}` : formatDayLabel(d))
  return startDay === endDay ? label(startDay) : `${label(startDay)} to ${label(endDay)}`
}

/** "4 Mar", plus the year when it is not the current year. */
export function formatShortDay(day: string, today: string = todayIst()): string {
  const base = DAY_MONTH_FMT.format(new Date(`${day}T12:00:00Z`))
  return yearOf(day) === yearOf(today) ? base : `${base} ${yearOf(day)}`
}

/** Where a trip stands by its dates: "Starts in 12 days", "Day 3 of 7", "Ended 4 Mar" (spec 0005, AC-4). */
export function tripStatusText(startDay: string, endDay: string, today: string = todayIst()): string {
  if (today < startDay) {
    const n = daysBetween(today, startDay)
    return `Starts in ${n} ${n === 1 ? 'day' : 'days'}`
  }
  if (today > endDay) return `Ended ${formatShortDay(endDay, today)}`
  return `Day ${daysBetween(startDay, today) + 1} of ${daysBetween(startDay, endDay) + 1}`
}
