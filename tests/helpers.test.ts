import { describe, expect, it } from 'vitest'
import { addMoney, moneyInput, splitEqual, sumMoney } from '../shared/money.js'
import { normalizePhone } from '../shared/phone.js'
import { sanitizeTravellerIds } from '../shared/schema/index.js'
import { compareTimeline, isBookingPast, isItemDone, istDayOf, todayIst, tripStage } from '../shared/time.js'

describe('money', () => {
  it('normalizes typed amounts to x.yy and rejects more than 2 decimals', () => {
    expect(moneyInput.parse('100')).toBe('100.00')
    expect(moneyInput.parse('100.5')).toBe('100.50')
    expect(moneyInput.safeParse('1.234').success).toBe(false)
  })

  it('adds without floating point errors', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30')
    expect(sumMoney(['1250.50', '99.99', '0.01'])).toBe('1350.50')
  })

  it('splits equally with the remainder to the earliest users, summing exactly', () => {
    const shares = splitEqual('100.00', ['a', 'b', 'c'])
    expect(shares.map((s) => s.amount)).toEqual(['33.34', '33.33', '33.33'])
    expect(sumMoney(shares.map((s) => s.amount))).toBe('100.00')
    expect(splitEqual('0.05', ['a', 'b', 'c']).map((s) => s.amount)).toEqual(['0.02', '0.02', '0.01'])
  })
})

describe('phone', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['00919876543210', '+919876543210'],
    ['+91 98765-43210', '+919876543210'],
    ['+44 20 7946 0958', '+442079460958'],
    ['(080) 1234-5678', '+918012345678'],
  ])('%s becomes %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected)
  })

  it('rejects numbers it cannot make valid', () => {
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('call me')).toBeNull()
  })
})

describe('time', () => {
  it('uses India dates', () => {
    expect(istDayOf('2026-12-20T18:29:59.999Z')).toBe('2026-12-20')
    expect(istDayOf('2026-12-20T18:30:00.000Z')).toBe('2026-12-21')
    expect(todayIst(new Date('2026-12-20T20:00:00.000Z'))).toBe('2026-12-21')
  })

  it('computes the stage, with the override applying only when it is later', () => {
    const trip = { startDay: '2026-12-20', endDay: '2026-12-25', stageOverride: null }
    expect(tripStage(trip, new Date('2026-12-10T06:00:00Z'))).toBe('planning')
    expect(tripStage(trip, new Date('2026-12-22T06:00:00Z'))).toBe('live')
    expect(tripStage(trip, new Date('2026-12-26T06:00:00Z'))).toBe('completed')
    expect(tripStage({ ...trip, stageOverride: 'live' }, new Date('2026-12-10T06:00:00Z'))).toBe('live')
    expect(tripStage({ ...trip, stageOverride: 'live' }, new Date('2026-12-26T06:00:00Z'))).toBe('completed')
    expect(tripStage({ ...trip, stageOverride: 'completed' }, new Date('2026-12-22T06:00:00Z'))).toBe('completed')
  })

  it('marks items done by override, by time, or by day', () => {
    const now = new Date('2026-12-21T10:00:00.000Z')
    const base = { startDay: '2026-12-21', endDay: null, startAt: null, endAt: null, doneOverride: null }
    // Spec 0010, AC-8: no end time means "Now" until the next timed entry, else the day's end.
    expect(isItemDone({ ...base, startAt: '2026-12-21T03:00:00.000Z' }, now)).toBe(false)
    expect(isItemDone({ ...base, startAt: '2026-12-21T03:00:00.000Z' }, now, '2026-12-21T09:00:00.000Z')).toBe(true)
    expect(isItemDone({ ...base, startAt: '2026-12-21T03:00:00.000Z' }, now, '2026-12-21T11:00:00.000Z')).toBe(false)
    expect(isItemDone({ ...base, startAt: '2026-12-21T03:00:00.000Z' }, new Date('2026-12-21T18:30:00.000Z'))).toBe(
      true,
    )
    expect(isItemDone({ ...base, startAt: '2026-12-21T03:00:00.000Z', endAt: '2026-12-21T09:59:00.000Z' }, now)).toBe(
      true,
    )
    expect(
      isItemDone(
        { ...base, startAt: '2026-12-21T03:00:00.000Z', endAt: '2026-12-21T10:30:00.000Z' },
        now,
        '2026-12-21T04:00:00.000Z',
      ),
    ).toBe(false)
    expect(isItemDone({ ...base, startAt: '2026-12-21T12:00:00.000Z' }, now)).toBe(false)
    expect(isItemDone({ ...base, startDay: '2026-12-20' }, now)).toBe(true)
    expect(isItemDone(base, now)).toBe(false)
    expect(isItemDone({ ...base, startDay: '2026-12-20', doneOverride: 'not_done' }, now)).toBe(false)
    expect(isItemDone({ ...base, doneOverride: 'done' }, now)).toBe(true)
    expect(isItemDone({ ...base, startDay: null }, now)).toBe(false)
  })

  it('knows when a booking is past', () => {
    const now = new Date('2026-12-21T10:00:00.000Z')
    expect(
      isBookingPast({ startDay: '2026-12-21', endDay: null, startAt: '2026-12-21T03:00:00.000Z', endAt: null }, now),
    ).toBe(true)
    expect(isBookingPast({ startDay: '2026-12-20', endDay: '2026-12-23', startAt: null, endAt: null }, now)).toBe(false)
  })

  it('orders the timeline: timed by time, then untimed items by sortKey, then bookings, ties by id', () => {
    const entries = [
      { _id: 'b1', kind: 'booking' as const, startAt: null },
      { _id: 'i2', kind: 'item' as const, startAt: null, sortKey: 'a1' },
      { _id: 'i1', kind: 'item' as const, startAt: null, sortKey: 'a0' },
      { _id: 'z', kind: 'booking' as const, startAt: '2026-12-21T03:00:00.000Z' },
      { _id: 'a', kind: 'item' as const, startAt: '2026-12-21T03:00:00.000Z' },
    ]
    expect(entries.sort(compareTimeline).map((e) => e._id)).toEqual(['a', 'z', 'i1', 'i2', 'b1'])
  })
})

describe('travellers', () => {
  it('drops non members silently and falls back to everyone', () => {
    expect(sanitizeTravellerIds(['a', 'gone', 'a'], ['a', 'b'])).toEqual(['a'])
    expect(sanitizeTravellerIds(['gone'], ['a', 'b'])).toEqual(['a', 'b'])
  })
})
