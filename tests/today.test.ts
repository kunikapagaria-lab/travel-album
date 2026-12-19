import { describe, expect, it } from 'vitest'
import { toContactView } from '../shared/schema/index.js'
import { istMoment } from '../shared/time.js'
import { toBookingView } from '../server/domain/bookings.js'
import { toItemView } from '../server/domain/items.js'
import { deriveToday, nextDoneOverride, type TodayInput } from '../src/lib/today.js'
import { EDITOR, makeBooking, makeContact, makeItem, makeTrip, OWNER } from './fixtures.js'

/** Spec 0010: the Today model, worked out from the cached lists with a fixed clock. */

const trip = makeTrip() // 2026-12-20 to 2026-12-25
const at = (day: string, clock: string) => istMoment(day, clock)
const ist = (day: string, clock: string) => new Date(at(day, clock))
const D2 = '2026-12-21'

const breakfast = makeItem(trip, { title: 'Breakfast', startDay: D2, startAt: at(D2, '09:00'), sortKey: 'a0' })
const museum = makeItem(trip, {
  title: 'Museum',
  startDay: D2,
  startAt: at(D2, '10:00'),
  endAt: at(D2, '12:30'),
  sortKey: 'a1',
})
const market = makeItem(trip, { title: 'Market', startDay: D2, startAt: null, sortKey: 'a2', place: null })
const train = makeBooking(trip, {
  type: 'train',
  title: 'Munnar to Kochi',
  startDay: D2,
  startAt: at(D2, '15:00'),
  endAt: at(D2, '18:00'),
  travellerIds: [OWNER],
  details: {},
} as never)
const flight = makeBooking(trip) // 2026-12-20, past by Day 2
const hotel = makeBooking(trip, {
  type: 'hotel',
  title: 'Tea County',
  startDay: '2026-12-20',
  endDay: '2026-12-23',
  startAt: at('2026-12-20', '14:00'),
  endAt: at('2026-12-23', '11:00'),
  from: { name: 'Tea County' },
  to: null,
  details: {},
  travellerIds: [EDITOR],
} as never)
const museumGuide = makeContact(trip, { name: 'Museum desk', role: 'other', link: { kind: 'item', id: museum._id } })
const dayDriver = makeContact(trip, { name: 'Ravi', role: 'driver', link: { kind: 'day', day: D2 } })

function input(over: Partial<TodayInput> = {}): TodayInput {
  return {
    trip,
    items: [breakfast, museum, market].map(toItemView),
    bookings: [flight, train, hotel].map((b) => toBookingView(b)),
    contacts: [museumGuide, dayDriver].map(toContactView),
    userId: OWNER,
    now: ist(D2, '11:00'),
    ...over,
  }
}

const titleOf = (r: ReturnType<typeof deriveToday>['nextUp']) =>
  r === null ? null : r.entry.kind === 'item' ? r.entry.item.title : r.entry.row.title

describe('deriveToday', () => {
  it('shows Now, Then, the ticket, the contact and directions on a live day (AC-5, AC-10, AC-11, AC-12)', () => {
    const t = deriveToday(input())
    expect(t.stage).toBe('live')
    expect(t.shownDay?.day).toBe(D2)
    expect(titleOf(t.nextUp)).toBe('Museum')
    expect(t.nextUp?.now).toBe(true)
    expect(titleOf(t.then)).toBe('Munnar to Kochi')
    expect(t.ticket?.title).toBe('Munnar to Kochi')
    expect(t.contact?.name).toBe('Museum desk')
    expect(t.directions).toContain('Kolukkumalai')
  })

  it('marks rows done by the clock and keeps the hotel stay as a continuing row (AC-7, AC-8)', () => {
    const t = deriveToday(input())
    const byTitle = Object.fromEntries(
      t.shownDay!.rows.map((r) => [r.entry.kind === 'item' ? r.entry.item.title : r.entry.row.title, r]),
    )
    expect(byTitle['Breakfast']!.done).toBe(true) // the museum started at 10:00
    expect(byTitle['Museum']!.done).toBe(false)
    expect(byTitle['Staying at Tea County']!.entry.continuing).toBe(true)
    expect(t.shownDay!.rows[0]!.entry.continuing).toBe(true)
  })

  it('uses the day contact when nothing is linked to Next up (AC-11)', () => {
    const t = deriveToday(input({ now: ist(D2, '13:00') }))
    expect(titleOf(t.nextUp)).toBe('Munnar to Kochi')
    expect(t.contact?.name).toBe('Ravi')
  })

  it('rolls to the next day once today is done, and ends with nothing (AC-6)', () => {
    const tomorrow = makeItem(trip, { title: 'Boat ride', startDay: '2026-12-22', startAt: at('2026-12-22', '08:00') })
    const items = [breakfast, museum, { ...market, doneOverride: 'done' as const }, tomorrow].map(toItemView)
    const t = deriveToday(input({ items, now: ist(D2, '19:00') }))
    expect(titleOf(t.nextUp)).toBe('Boat ride')
    expect(t.rolled).toBe(true)

    const end = deriveToday(input({ items: [], bookings: [], now: ist('2026-12-25', '20:00') }))
    expect(end.nextUp).toBeNull()
  })

  it('shows Day 1 when started early, and no shown day while planning or completed (AC-14, AC-1)', () => {
    const early = deriveToday(input({ trip: { ...trip, stageOverride: 'live' }, now: ist('2026-12-18', '10:00') }))
    expect(early.liveEarly).toBe(true)
    expect(early.handSet).toBe(true)
    expect(early.shownDay?.day).toBe('2026-12-20')
    expect(titleOf(early.nextUp)).toBe('BLR to COK')

    expect(deriveToday(input({ now: ist('2026-12-18', '10:00') })).shownDay).toBeNull()
    const done = deriveToday(input({ now: ist('2026-12-27', '10:00') }))
    expect(done.stage).toBe('completed')
    expect(done.handSet).toBe(false)
  })

  it('hides the ticket for someone who travels on nothing left (AC-10)', () => {
    expect(deriveToday(input({ userId: EDITOR })).ticket?.title).toBe('Tea County')
    expect(deriveToday(input({ userId: EDITOR, now: ist('2026-12-24', '10:00') })).ticket).toBeNull()
  })
})

describe('nextDoneOverride (AC-9)', () => {
  it('sets the wanted state, or clears it when the clock agrees', () => {
    expect(nextDoneOverride({ done: false, clockDone: false })).toBe('done')
    expect(nextDoneOverride({ done: true, clockDone: false })).toBeNull()
    expect(nextDoneOverride({ done: true, clockDone: true })).toBe('not_done')
    expect(nextDoneOverride({ done: false, clockDone: true })).toBeNull()
  })
})
