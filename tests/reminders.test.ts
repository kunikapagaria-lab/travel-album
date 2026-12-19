import { describe, expect, it } from 'vitest'
import {
  deriveReminders,
  nextDueAt,
  reminderTarget,
  type DeriveInput,
  type ReminderBooking,
  type ReminderItem,
} from '../shared/reminders.js'
import { defaultReminderSettings, markReadInput, reminderSettingsInput } from '../shared/schema/index.js'
import { istMoment, nextStartAfter, timedStartsByDay } from '../shared/time.js'
import {
  groupByTrip,
  manyText,
  mergeReadKeys,
  planToasts,
  readBatches,
  reminderIdentity,
} from '../src/lib/reminder-rules.js'
import { EDITOR, makeBooking, makeItem, makeTrip, OWNER, STRANGER } from './fixtures.js'

/** Spec 0012. Times are India time; `at('2026-12-21', '10:30')` is the exact moment. */
const at = istMoment
const D21 = '2026-12-21'

const trip = makeTrip({ startDay: '2026-12-20', endDay: '2026-12-25' })
const tripView = {
  id: trip._id,
  name: trip.name,
  startDay: trip.startDay,
  endDay: trip.endDay,
  stageOverride: trip.stageOverride,
  members: trip.members,
}

const asItem = (i: ReturnType<typeof makeItem>): ReminderItem => ({ ...i, id: i._id })
const asBooking = (b: ReturnType<typeof makeBooking>): ReminderBooking => ({ ...b, id: b._id })

function input(
  over: Omit<Partial<DeriveInput>, 'now'> & { items?: ReminderItem[]; bookings?: ReminderBooking[]; now: string },
): DeriveInput {
  const { items = [], bookings = [], now, userId = OWNER, ...rest } = over
  return {
    trips: [tripView],
    itemsByTrip: { [trip._id]: items },
    bookingsByTrip: { [trip._id]: bookings },
    settings: defaultReminderSettings(),
    readKeys: new Set(),
    userId,
    now: new Date(now),
    ...rest,
  }
}

const walk = asItem(makeItem(trip, { title: 'Tea garden walk', startDay: D21, startAt: at(D21, '10:30') }))

describe('AC-1: a reminder before a timed item', () => {
  it('becomes due at start minus the lead time, and not a second before', () => {
    const quiet = { ...defaultReminderSettings(), morningSummary: false }
    expect(deriveReminders(input({ items: [walk], now: at(D21, '09:59'), settings: quiet }))).toEqual([])
    const [r] = deriveReminders(input({ items: [walk], now: at(D21, '10:00'), settings: quiet }))
    expect(r).toMatchObject({
      type: 'beforeItem',
      title: 'Tea garden walk',
      dueAt: at(D21, '10:00'),
      key: `beforeItem:item:${walk.id}:${at(D21, '10:00')}`,
      ref: { kind: 'item', id: walk.id, day: D21 },
      read: false,
    })
  })

  it('gives nothing for an item with no start time', () => {
    const untimed = asItem(makeItem(trip, { startDay: D21, startAt: null }))
    expect(
      deriveReminders(
        input({
          items: [untimed],
          now: at(D21, '12:00'),
          settings: { ...defaultReminderSettings(), morningSummary: false },
        }),
      ),
    ).toEqual([])
  })

  it('shows no reminder for an item that is done, even when its due time has passed', () => {
    const done = { ...walk, doneOverride: 'done' as const }
    expect(
      deriveReminders(
        input({
          items: [done],
          now: at(D21, '10:15'),
          settings: { ...defaultReminderSettings(), morningSummary: false },
        }),
      ),
    ).toEqual([])
  })

  it('uses the flight lead time for flights and the normal lead time for other bookings', () => {
    const flight = asBooking(
      makeBooking(trip, {
        type: 'flight',
        startDay: D21,
        endDay: null,
        startAt: at(D21, '06:00'),
        endAt: at(D21, '08:00'),
      }),
    )
    const train = asBooking(
      makeBooking(trip, {
        type: 'train',
        details: {},
        title: 'Train',
        startDay: D21,
        endDay: null,
        startAt: at(D21, '12:00'),
        endAt: at(D21, '16:00'),
      }),
    )
    const quiet = { ...defaultReminderSettings(), morningSummary: false }
    const [f] = deriveReminders(input({ bookings: [flight, train], now: at(D21, '03:00'), settings: quiet }))
    expect(f).toMatchObject({ title: 'BLR to COK', dueAt: at(D21, '03:00') })
    const [t] = deriveReminders(input({ bookings: [train], now: at(D21, '11:30'), settings: quiet }))
    expect(t).toMatchObject({ title: 'Train', dueAt: at(D21, '11:30') })
  })

  it('treats a booking with no end time as past at its start (AC-5)', () => {
    const b = asBooking(
      makeBooking(trip, {
        type: 'train',
        details: {},
        title: 'Train',
        startDay: D21,
        endDay: null,
        startAt: at(D21, '07:00'),
        endAt: null,
      }),
    )
    const quiet = { ...defaultReminderSettings(), morningSummary: false }
    expect(
      deriveReminders(input({ bookings: [b], now: at(D21, '06:30'), settings: quiet })).map((r) => r.type),
    ).toEqual(['beforeItem'])
    const later = new Date(Date.parse(at(D21, '07:00')) + 1).toISOString()
    expect(deriveReminders(input({ bookings: [b], now: later, settings: quiet }))).toEqual([])
  })
})

describe('AC-2: who gets what', () => {
  const flight = asBooking(
    makeBooking(trip, {
      startDay: D21,
      endDay: null,
      startAt: at(D21, '06:00'),
      endAt: at(D21, '08:00'),
      travellerIds: [OWNER],
    }),
  )
  const quiet = { ...defaultReminderSettings(), morningSummary: false }

  it('sends a booking reminder only to the people on it', () => {
    expect(deriveReminders(input({ bookings: [flight], now: at(D21, '03:00'), settings: quiet }))).toHaveLength(1)
    expect(
      deriveReminders(input({ bookings: [flight], now: at(D21, '03:00'), settings: quiet, userId: EDITOR })),
    ).toEqual([])
  })

  it('sends an itinerary item reminder to every member, and to nobody else', () => {
    const now = at(D21, '10:00')
    expect(deriveReminders(input({ items: [walk], now, userId: EDITOR, settings: quiet }))).toHaveLength(1)
    expect(deriveReminders(input({ items: [walk], now, userId: STRANGER, settings: quiet }))).toEqual([])
  })
})

describe('AC-3: the morning summary', () => {
  const settings = { ...defaultReminderSettings(), beforeItem: false }
  const early = asItem(makeItem(trip, { title: 'Train to Gaya', startDay: D21, startAt: at(D21, '06:40') }))
  const untimed = asItem(makeItem(trip, { title: 'Market', startDay: D21, startAt: null, sortKey: 'a1' }))
  const mine = asBooking(
    makeBooking(trip, {
      title: 'Hotel',
      type: 'hotel',
      details: {},
      startDay: D21,
      endDay: null,
      startAt: null,
      endAt: null,
      travellerIds: [OWNER],
    }),
  )
  const notMine = asBooking(
    makeBooking(trip, {
      title: 'Other room',
      type: 'hotel',
      details: {},
      startDay: D21,
      endDay: null,
      startAt: null,
      endAt: null,
      travellerIds: [EDITOR],
    }),
  )

  it('counts the items that start that day plus your bookings, and names the earliest', () => {
    const list = deriveReminders(
      input({ items: [untimed, early, walk], bookings: [mine, notMine], now: at(D21, '07:00'), settings }),
    )
    const morning = list.find((r) => r.type === 'morning')!
    expect(morning.body).toBe('4 things today, first: Train to Gaya at 06:40')
    expect(morning.dueAt).toBe(at(D21, '07:00'))
    expect(morning.ref).toEqual({ kind: 'day', day: D21 })
    expect(morning.key).toBe(`morning:${trip._id}:${D21}:${at(D21, '07:00')}`)
  })

  it('says so when a day is empty, and is not due before the morning time', () => {
    const list = deriveReminders(input({ now: at('2026-12-23', '07:00'), settings }))
    expect(list.map((r) => r.body)).toEqual(['Nothing planned today'])
    expect(deriveReminders(input({ now: at('2026-12-23', '06:59'), settings }))).toEqual([])
  })

  it('stays until the end of its day, then drops', () => {
    expect(deriveReminders(input({ now: at('2026-12-23', '23:59'), settings }))).toHaveLength(1)
    expect(deriveReminders(input({ now: at('2026-12-24', '00:00'), settings })).map((r) => r.ref)).not.toContainEqual({
      kind: 'day',
      day: '2026-12-23',
    })
  })
})

describe('AC-4: the leave by alert', () => {
  const settings = { ...defaultReminderSettings(), beforeItem: false, morningSummary: false }
  const travel = { ...walk, travelMinutes: 45 }

  it('is due 10 minutes before the leave time and reads with the leave time and travel time', () => {
    expect(deriveReminders(input({ items: [travel], now: at(D21, '09:34'), settings }))).toEqual([])
    const [r] = deriveReminders(input({ items: [travel], now: at(D21, '09:35'), settings }))
    expect(r).toMatchObject({
      type: 'leaveBy',
      dueAt: at(D21, '09:35'),
      body: 'Leave by 09:45 for Tea garden walk (45 min)',
    })
    expect(r!.key).toBe(`leaveBy:item:${walk.id}:${at(D21, '09:35')}`)
  })

  it('does not exist without a travel time', () => {
    expect(deriveReminders(input({ items: [walk], now: at(D21, '09:50'), settings }))).toEqual([])
  })

  it('is dropped once the item is done', () => {
    const done = { ...travel, doneOverride: 'done' as const }
    expect(deriveReminders(input({ items: [done], now: at(D21, '09:50'), settings }))).toEqual([])
  })
})

describe('AC-5: how long a reminder shows', () => {
  const quiet = { ...defaultReminderSettings(), morningSummary: false }

  it('drops 24 hours after it was due', () => {
    const early = asItem(makeItem(trip, { startDay: D21, startAt: at(D21, '10:30'), doneOverride: 'not_done' }))
    expect(deriveReminders(input({ items: [early], now: at(D21, '10:00'), settings: quiet }))).toHaveLength(1)
    expect(deriveReminders(input({ items: [early], now: at('2026-12-22', '09:59'), settings: quiet }))).toHaveLength(1)
    expect(deriveReminders(input({ items: [early], now: at('2026-12-22', '10:00'), settings: quiet }))).toEqual([])
  })

  it('gives a moved item a fresh, unread reminder', () => {
    const first = deriveReminders(input({ items: [walk], now: at(D21, '10:00'), settings: quiet }))[0]!
    const moved = { ...walk, startAt: at(D21, '11:00') }
    const readKeys = new Set([first.key])
    const after = deriveReminders(input({ items: [moved], now: at(D21, '10:30'), settings: quiet, readKeys }))[0]!
    expect(after.key).not.toBe(first.key)
    expect(after.dueAt).toBe(at(D21, '10:30'))
    expect(after.read).toBe(false)
  })

  it('shows a reminder as read once its key is read', () => {
    const [r] = deriveReminders(input({ items: [walk], now: at(D21, '10:00'), settings: quiet }))
    const [again] = deriveReminders(
      input({ items: [walk], now: at(D21, '10:00'), settings: quiet, readKeys: new Set([r!.key]) }),
    )
    expect(again!.read).toBe(true)
  })

  it('orders newest first', () => {
    const later = asItem(makeItem(trip, { startDay: D21, startAt: at(D21, '10:45') }))
    const list = deriveReminders(input({ items: [walk, later], now: at(D21, '10:20'), settings: quiet }))
    expect(list.map((r) => r.dueAt)).toEqual([at(D21, '10:15'), at(D21, '10:00')])
  })
})

describe('AC-13, AC-10, AC-11: which trips and types produce reminders', () => {
  const quiet = { ...defaultReminderSettings(), morningSummary: false }

  it('shows the night before a 01:00 flight on a trip still in planning', () => {
    const t = makeTrip({ startDay: D21, endDay: '2026-12-25' })
    const view = {
      id: t._id,
      name: t.name,
      startDay: t.startDay,
      endDay: t.endDay,
      stageOverride: null,
      members: t.members,
    }
    const night = asBooking(
      makeBooking(t, { startDay: D21, endDay: null, startAt: at(D21, '01:00'), endAt: at(D21, '03:00') }),
    )
    const base = {
      trips: [view],
      itemsByTrip: { [t._id]: [] },
      bookingsByTrip: { [t._id]: [night] },
      settings: quiet,
      readKeys: new Set<string>(),
      userId: OWNER,
    }
    const list = deriveReminders({ ...base, now: new Date(at('2026-12-20', '22:00')) })
    expect(list).toHaveLength(1)
    expect(list[0]!.dueAt).toBe(at('2026-12-20', '22:00'))
  })

  it('produces nothing for a trip ended by hand or by date', () => {
    const ended = { ...tripView, stageOverride: 'completed' as const }
    expect(deriveReminders(input({ items: [walk], now: at(D21, '10:00'), trips: [ended] }))).toEqual([])
    expect(deriveReminders(input({ items: [walk], now: at('2026-12-26', '10:00') }))).toEqual([])
  })

  it('produces nothing for a muted trip, or a type that is switched off', () => {
    expect(
      deriveReminders(
        input({ items: [walk], now: at(D21, '10:00'), settings: { ...quiet, mutedTripIds: [trip._id] } }),
      ),
    ).toEqual([])
    expect(
      deriveReminders(input({ items: [walk], now: at(D21, '10:00'), settings: { ...quiet, beforeItem: false } })),
    ).toEqual([])
  })

  it('skips a trip whose items or bookings are not on this phone yet', () => {
    const none = {
      trips: [tripView],
      itemsByTrip: {},
      bookingsByTrip: {},
      settings: quiet,
      readKeys: new Set<string>(),
      userId: OWNER,
      now: new Date(at(D21, '10:00')),
    }
    expect(deriveReminders(none)).toEqual([])
  })

  it('uses your own lead time', () => {
    const [r] = deriveReminders(
      input({ items: [walk], now: at(D21, '09:30'), settings: { ...quiet, leadMinutes: 60 } }),
    )
    expect(r!.dueAt).toBe(at(D21, '09:30'))
  })
})

describe('keys, next due and targets', () => {
  const quiet = { ...defaultReminderSettings(), morningSummary: false }

  it('gives the same key on every device for the same inputs', () => {
    const a = deriveReminders(input({ items: [walk], now: at(D21, '10:00'), settings: quiet }))
    const b = deriveReminders(input({ items: [walk], now: at(D21, '10:20'), settings: quiet, userId: EDITOR }))
    expect(a[0]!.key).toBe(b[0]!.key)
  })

  it('reports the next moment a reminder becomes due', () => {
    expect(nextDueAt(input({ items: [walk], now: at(D21, '08:00'), settings: quiet }))).toBe(at(D21, '10:00'))
    expect(nextDueAt(input({ items: [walk], now: at(D21, '11:00'), settings: quiet }))).toBeNull()
  })

  it('opens the plan on the day, the booking details, or Today', () => {
    expect(reminderTarget({ tripId: 't', ref: { kind: 'item', id: 'i', day: D21 } })).toEqual({
      to: '/trips/$tripId/plan',
      params: { tripId: 't' },
      search: { day: D21 },
    })
    expect(reminderTarget({ tripId: 't', ref: { kind: 'booking', id: 'b', day: D21 } })).toEqual({
      to: '/trips/$tripId/tickets',
      params: { tripId: 't' },
      search: { booking: 'b' },
    })
    expect(reminderTarget({ tripId: 't', ref: { kind: 'day', day: D21 } })).toEqual({
      to: '/trips/$tripId',
      params: { tripId: 't' },
    })
  })
})

describe('the shared time helpers moved from Today (build step 1)', () => {
  it('finds the next later start, and lists timed starts per day', () => {
    expect(nextStartAfter(['b', 'a', 'd'], 'a')).toBe('b')
    expect(nextStartAfter(['a'], 'a')).toBeNull()
    const starts = timedStartsByDay(
      [
        { startDay: D21, startAt: 'x1' },
        { startDay: null, startAt: null },
        { startDay: D21, startAt: null },
      ],
      [
        { type: 'hotel', startDay: D21, endDay: '2026-12-23', startAt: 'h1', endAt: 'h2' },
        { type: 'flight', startDay: D21, endDay: '2026-12-22', startAt: 'f1', endAt: 'f2' },
      ],
    )
    expect(starts.get(D21)).toEqual(['x1', 'h1', 'f1'])
    expect(starts.get('2026-12-23')).toEqual(['h2'])
    expect(starts.has('2026-12-22')).toBe(false)
  })
})

describe('AC-10: settings validation', () => {
  const ok = { ...defaultReminderSettings() }
  it('accepts the defaults', () => {
    expect(reminderSettingsInput.safeParse(ok).success).toBe(true)
  })
  it('refuses lead times and morning times out of range', () => {
    expect(reminderSettingsInput.safeParse({ ...ok, leadMinutes: 4 }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, leadMinutes: 721 }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, flightLeadMinutes: 14 }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, flightLeadMinutes: 1441 }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, morningTime: '04:59' }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, morningTime: '11:01' }).success).toBe(false)
    expect(reminderSettingsInput.safeParse({ ...ok, leadMinutes: 30.5 }).success).toBe(false)
  })
  it('accepts the edges', () => {
    expect(
      reminderSettingsInput.safeParse({ ...ok, leadMinutes: 5, flightLeadMinutes: 1440, morningTime: '11:00' }).success,
    ).toBe(true)
    expect(
      reminderSettingsInput.safeParse({ ...ok, leadMinutes: 720, flightLeadMinutes: 15, morningTime: '05:00' }).success,
    ).toBe(true)
  })
})

describe('read requests', () => {
  const key = (t: string) => `${t}:item:x:2026-12-21T04:30:00.000Z`
  it('needs a key that starts with its type, and at most 100 reads', () => {
    const tripId = trip._id
    expect(
      markReadInput.safeParse({ tripId, reads: [{ type: 'beforeItem', dedupeKey: key('beforeItem') }] }).success,
    ).toBe(true)
    expect(
      markReadInput.safeParse({ tripId, reads: [{ type: 'leaveBy', dedupeKey: key('beforeItem') }] }).success,
    ).toBe(false)
    expect(markReadInput.safeParse({ tripId, reads: [] }).success).toBe(false)
    const many = Array.from({ length: 101 }, (_, i) => ({ type: 'beforeItem', dedupeKey: `${key('beforeItem')}${i}` }))
    expect(markReadInput.safeParse({ tripId, reads: many }).success).toBe(false)
  })
})

describe('AC-7: toasts', () => {
  const quiet = { ...defaultReminderSettings(), morningSummary: false }
  const three = [0, 15, 30].map((m) =>
    asItem(
      makeItem(trip, {
        title: `Item ${m}`,
        startDay: D21,
        startAt: new Date(Date.parse(at(D21, '10:30')) + m * 60000).toISOString(),
      }),
    ),
  )
  const list = () => deriveReminders(input({ items: three, now: at(D21, '10:30'), settings: quiet }))

  it('shows one reminder with its own text, and three as one "3 reminders" toast', () => {
    expect(planToasts(list().slice(0, 1), new Set()).plan.kind).toBe('one')
    const { plan, toastedNow } = planToasts(list(), new Set())
    expect(plan).toEqual({ kind: 'many', count: 3 })
    expect(manyText(3)).toBe('3 reminders')
    expect(toastedNow).toHaveLength(3)
  })

  it('never toasts a key twice, but toasts a new one on its own', () => {
    const all = list()
    const toasted = new Set(all.map((r) => r.key))
    expect(planToasts(all, toasted).plan.kind).toBe('none')
    const extra = deriveReminders(
      input({
        items: [...three, asItem(makeItem(trip, { startDay: D21, startAt: at(D21, '11:15') }))],
        now: at(D21, '10:45'),
        settings: quiet,
      }),
    )
    const fresh = planToasts(extra, toasted)
    expect(fresh.plan.kind).toBe('one')
  })

  it('does not toast a read reminder', () => {
    const readKeys = new Set(list().map((r) => r.key))
    const read = deriveReminders(input({ items: three, now: at(D21, '10:30'), settings: quiet, readKeys }))
    expect(planToasts(read, new Set()).plan.kind).toBe('none')
  })

  it('counts replacements of what was already showing as toasted, though they stay unread', () => {
    const before = list()
    const after = deriveReminders(
      input({ items: three, now: at(D21, '10:30'), settings: { ...quiet, leadMinutes: 45 } }),
    )
    const suppress = new Set(before.map(reminderIdentity))
    const { plan, toastedNow } = planToasts(after, new Set(), suppress)
    expect(plan.kind).toBe('none')
    expect(toastedNow.length).toBe(after.filter((r) => !r.read).length)
    expect(after.every((r) => !r.read)).toBe(true)
  })
})

describe('AC-8, AC-9: read keys and batches', () => {
  it('merges cached and server keys without replacing, and drops keys too old to matter', () => {
    const now = new Date(at(D21, '12:00'))
    const fresh = `beforeItem:item:a:${at(D21, '10:00')}`
    const server = `beforeItem:item:b:${at(D21, '11:00')}`
    const ancient = `beforeItem:item:c:${at('2026-12-10', '10:00')}`
    expect(mergeReadKeys([fresh, ancient], [server], now).sort()).toEqual([fresh, server].sort())
    expect(mergeReadKeys(undefined, [], now)).toEqual([])
  })

  it('sends one request per trip, and at most 100 reads each', () => {
    const t2 = makeTrip()
    const mk = (tripId: string, i: number) => ({
      key: `beforeItem:item:${i}:${at(D21, '10:00')}`,
      type: 'beforeItem' as const,
      tripId,
      tripName: tripId,
      ref: { kind: 'item' as const, id: String(i), day: D21 },
      dueAt: at(D21, '10:00'),
      expiresAt: at(D21, '12:00'),
      title: 't',
      body: 'b',
      read: false,
    })
    const list = [...Array.from({ length: 120 }, (_, i) => mk(trip._id, i)), mk(t2._id, 999)]
    const batches = readBatches(list)
    expect(batches.map((b) => [b.tripId, b.reads.length])).toEqual([
      [trip._id, 100],
      [trip._id, 20],
      [t2._id, 1],
    ])
    expect(groupByTrip(list).map((g) => g.tripId)).toEqual([trip._id, t2._id])
  })
})
