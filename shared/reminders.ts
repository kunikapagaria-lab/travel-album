/**
 * Reminders (spec 0012): worked out on the phone from the trip data it already
 * keeps, never stored. Pure, so tests can import it and a later push feature
 * can run the same rules on the server.
 *
 * A reminder is `not yet due -> due (unread) -> read`, or `-> dropped` once its
 * window ends. Its key is fully decided by type, what it is about, and its due
 * moment, so every device gives the same key for the same reminder.
 */
import type { ReminderSettings, ReminderType } from './schema/reminder-settings.js'
import {
  addDays,
  compareTimeline,
  dayRange,
  formatTimeIst,
  isBookingPast,
  isItemDone,
  istMoment,
  nextStartAfter,
  timedStartsByDay,
  tripStage,
  type Stage,
  type TimelineEntry,
} from './time.js'

/** A leave by alert comes this many minutes before you have to leave (AC-4). */
export const LEAVE_HEADS_UP_MIN = 10
/** A reminder shows for at most this long after it is due (AC-5). */
export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000
/** How far back the server lists read records: covers every reminder that can still show (spec 0012). */
export const READ_WINDOW_MS = 48 * 60 * 60 * 1000

const MINUTE_MS = 60 * 1000

export interface ReminderTrip {
  id: string
  name: string
  startDay: string
  endDay: string
  stageOverride: Stage | null
  members: readonly { userId: string }[]
}

export interface ReminderItem {
  id: string
  title: string
  startDay: string | null
  endDay: string | null
  startAt: string | null
  endAt: string | null
  sortKey: string
  doneOverride: 'done' | 'not_done' | null
  /** Older saved copies may not have it yet. */
  travelMinutes?: number | null
}

export interface ReminderBooking {
  id: string
  type: string
  title: string
  startDay: string
  endDay: string | null
  startAt: string | null
  endAt: string | null
  travellerIds: readonly string[]
  travelMinutes?: number | null
}

export type ReminderRef = { kind: 'item' | 'booking'; id: string; day: string } | { kind: 'day'; day: string }

export interface Reminder {
  /** The dedupeKey: `beforeItem:item:<id>:<dueAt>` and so on. */
  key: string
  type: ReminderType
  tripId: string
  tripName: string
  ref: ReminderRef
  /** ISO moment it becomes due. */
  dueAt: string
  /** ISO moment it drops off: dueAt + 24 h, or for the morning summary the end of its India day. */
  expiresAt: string
  title: string
  body: string
  read: boolean
}

export interface DeriveInput {
  trips: readonly ReminderTrip[]
  itemsByTrip: Readonly<Record<string, readonly ReminderItem[] | undefined>>
  bookingsByTrip: Readonly<Record<string, readonly ReminderBooking[] | undefined>>
  settings: ReminderSettings
  readKeys: ReadonlySet<string>
  userId: string
  now: Date
}

const minus = (iso: string, minutes: number) => new Date(Date.parse(iso) - minutes * MINUTE_MS).toISOString()

/** The first start of a timeline entry, as a short line: "Train to Gaya at 06:40", or the title alone when untimed. */
const describe = (title: string, startAt: string | null) => (startAt ? `${title} at ${formatTimeIst(startAt)}` : title)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Every reminder the trips can produce, due or not, with the done, past,
 * muted and completed rules checked at `now`. Windows are applied by the callers.
 */
function candidates(input: DeriveInput): Reminder[] {
  const { settings, readKeys, userId, now } = input
  const muted = new Set(settings.mutedTripIds)
  const out: Reminder[] = []

  for (const trip of input.trips) {
    if (muted.has(trip.id)) continue
    if (!trip.members.some((m) => m.userId === userId)) continue
    // Completed trips, by date or by hand, produce nothing (AC-13). Other stages produce by due time.
    if (tripStage(trip, now) === 'completed') continue
    const items = input.itemsByTrip[trip.id]
    const bookings = input.bookingsByTrip[trip.id]
    // A trip whose data is not on this phone yet produces nothing until it syncs.
    if (!items || !bookings) continue
    const mine = bookings.filter((b) => b.travellerIds.includes(userId))
    const startsByDay = timedStartsByDay(items, bookings)

    const push = (r: Omit<Reminder, 'tripId' | 'tripName' | 'expiresAt' | 'read'> & { expiresAt?: string }) => {
      const { expiresAt, ...rest } = r
      out.push({
        ...rest,
        tripId: trip.id,
        tripName: trip.name,
        expiresAt: expiresAt ?? new Date(Date.parse(r.dueAt) + REMINDER_WINDOW_MS).toISOString(),
        read: readKeys.has(r.key),
      })
    }

    /** The before and leave by reminders of one thing that starts at a moment (AC-1, AC-4). */
    const timed = (
      kind: 'item' | 'booking',
      id: string,
      title: string,
      day: string,
      startAt: string,
      lead: number,
      travel: number | null | undefined,
    ) => {
      const ref: ReminderRef = { kind, id, day }
      if (settings.beforeItem) {
        const dueAt = minus(startAt, lead)
        push({
          key: `beforeItem:${kind}:${id}:${dueAt}`,
          type: 'beforeItem',
          ref,
          dueAt,
          title,
          body: `Starts at ${formatTimeIst(startAt)}`,
        })
      }
      if (settings.leaveBy && travel) {
        const leaveAt = minus(startAt, travel)
        const dueAt = minus(leaveAt, LEAVE_HEADS_UP_MIN)
        push({
          key: `leaveBy:${kind}:${id}:${dueAt}`,
          type: 'leaveBy',
          ref,
          dueAt,
          title,
          body: `Leave by ${formatTimeIst(leaveAt)} for ${title} (${travel} min)`,
        })
      }
    }

    for (const it of items) {
      if (!it.startAt || !it.startDay) continue
      const next = nextStartAfter(startsByDay.get(it.startDay) ?? [], it.startAt)
      if (isItemDone(it, now, next)) continue
      timed('item', it.id, it.title, it.startDay, it.startAt, settings.leadMinutes, it.travelMinutes)
    }

    for (const b of mine) {
      if (!b.startAt) continue
      if (isBookingPast(b, now)) continue
      const lead = b.type === 'flight' ? settings.flightLeadMinutes : settings.leadMinutes
      timed('booking', b.id, b.title, b.startDay, b.startAt, lead, b.travelMinutes)
    }

    if (settings.morningSummary) {
      for (const day of dayRange(trip.startDay, trip.endDay)) {
        const dueAt = istMoment(day, settings.morningTime)
        const entries: (TimelineEntry & { title: string })[] = [
          ...items
            .filter((it) => it.startDay === day)
            .map((it): TimelineEntry & { title: string } => ({
              _id: it.id,
              kind: 'item',
              startAt: it.startAt,
              sortKey: it.sortKey,
              title: it.title,
            })),
          ...mine
            .filter((b) => b.startDay === day)
            .map((b): TimelineEntry & { title: string } => ({
              _id: b.id,
              kind: 'booking',
              startAt: b.startAt,
              title: b.title,
            })),
        ].sort(compareTimeline)
        const first = entries[0]
        // A day with nothing on it gets no summary: "Nothing planned today" is not worth a notification.
        if (!first) continue
        push({
          key: `morning:${trip.id}:${day}:${dueAt}`,
          type: 'morning',
          ref: { kind: 'day', day },
          dueAt,
          expiresAt: istMoment(addDays(day, 1), '00:00'),
          title: 'Today',
          body: `${plural(entries.length, 'thing', 'things')} today, first: ${describe(first.title, first.startAt)}`,
        })
      }
    }
  }
  return out
}

/**
 * The reminders showing right now, newest first: `dueAt <= now < expiresAt`,
 * for trips that are not muted or completed, types switched on, and bookings
 * you travel on (AC-1 to AC-5, AC-13).
 */
export function deriveReminders(input: DeriveInput): Reminder[] {
  const t = input.now.getTime()
  return candidates(input)
    .filter((r) => Date.parse(r.dueAt) <= t && t < Date.parse(r.expiresAt))
    .sort((a, b) => (a.dueAt === b.dueAt ? (a.key < b.key ? -1 : 1) : a.dueAt < b.dueAt ? 1 : -1))
}

/** The soonest moment after now that a reminder becomes due, or null. Lets a caller wake exactly then. */
export function nextDueAt(input: DeriveInput): string | null {
  const t = input.now.getTime()
  let best: string | null = null
  for (const r of candidates(input)) {
    if (Date.parse(r.dueAt) > t && (best === null || r.dueAt < best)) best = r.dueAt
  }
  return best
}

/** Reminders you have not read yet. */
export const unreadReminders = (list: readonly Reminder[]) => list.filter((r) => !r.read)

/** Where a reminder opens (AC-6): the Plan page on its day, the booking's details sheet, or Today. */
export function reminderTarget(r: Pick<Reminder, 'tripId' | 'ref'>): {
  to: string
  params: { tripId: string }
  search?: Record<string, string>
} {
  if (r.ref.kind === 'item')
    return { to: '/trips/$tripId/plan', params: { tripId: r.tripId }, search: { day: r.ref.day } }
  if (r.ref.kind === 'booking')
    return { to: '/trips/$tripId/tickets', params: { tripId: r.tripId }, search: { booking: r.ref.id } }
  return { to: '/trips/$tripId', params: { tripId: r.tripId } }
}
