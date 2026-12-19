import { describe, expect, it } from 'vitest'
import {
  categoryRows,
  dayCount,
  daysText,
  distinctPlaces,
  endedEarly,
  paymentLines,
  personName,
  pickPhotos,
  summaryTiles,
} from '../src/lib/summary-rules.js'

const place = (name: string) => ({ place: { name } })

describe('days (spec 0023, AC-5, AC-6)', () => {
  it('counts the start and the end day', () => {
    expect(dayCount('2026-12-20', '2026-12-26')).toBe(7)
    expect(dayCount('2026-12-20', '2026-12-20')).toBe(1)
    expect(dayCount('2026-12-30', '2027-01-02')).toBe(4)
  })

  it('words the count', () => {
    expect(daysText(7)).toBe('7 days')
    expect(daysText(1)).toBe('1 day')
  })
})

describe('different places (AC-7)', () => {
  it('counts a place once across spellings', () => {
    expect(distinctPlaces([place('Taj Mahal'), place(' taj mahal '), place('TAJ   MAHAL'), place('Agra Fort')])).toBe(2)
  })

  it('counts nothing for an item with no place', () => {
    expect(distinctPlaces([{ place: null }, place('Kochi')])).toBe(1)
    expect(distinctPlaces([])).toBe(0)
  })
})

describe('trip in numbers (AC-6)', () => {
  it('always shows days and companions, and hides places and bookings at 0', () => {
    const tiles = summaryTiles({ days: 7, places: 0, bookings: 0, companions: 3 })
    expect(tiles.map((t) => t.key)).toEqual(['days', 'companions'])
  })

  it('shows every tile when each has a count, with singular labels at 1', () => {
    const tiles = summaryTiles({ days: 1, places: 1, bookings: 4, companions: 1 })
    expect(tiles.map((t) => `${t.count} ${t.label}`)).toEqual(['1 Day', '1 Place', '4 Bookings', '1 Companion'])
  })
})

describe('spending by category (AC-10)', () => {
  it('lists only categories with spending, largest first', () => {
    const rows = categoryRows([
      { category: 'food', amount: '300.00' },
      { category: 'stay', amount: '5000.00' },
      { category: 'food', amount: '250.50' },
      { category: 'travel', amount: '1200.00' },
    ])
    expect(rows.map((r) => [r.label, r.amount])).toEqual([
      ['Stay', '5000.00'],
      ['Travel', '1200.00'],
      ['Food', '550.50'],
    ])
  })

  it('is empty with no expenses', () => {
    expect(categoryRows([])).toEqual([])
  })
})

describe('who owes whom (AC-10)', () => {
  const expense = (paidBy: string, amount: string, shares: Record<string, string>) => ({
    paidBy,
    amount,
    shares: Object.entries(shares).map(([userId, a]) => ({ userId, amount: a })),
  })

  it('works out the payments from the same rule as the Money tab', () => {
    const lines = paymentLines([expense('asha', '2400.00', { asha: '1200.00', ravi: '1200.00' })], [])
    expect(lines).toEqual([{ from: 'ravi', to: 'asha', amount: '1200.00' }])
  })

  it('is empty once a payment settles it', () => {
    const lines = paymentLines(
      [expense('asha', '2400.00', { asha: '1200.00', ravi: '1200.00' })],
      [{ fromUserId: 'ravi', toUserId: 'asha', amount: '1200.00' }],
    )
    expect(lines).toEqual([])
  })
})

describe('names on the money lines (AC-16)', () => {
  const members = [{ userId: 'a', name: 'Asha' }]
  const former = [{ userId: 'b', name: 'Ravi' }]
  it('uses a companion, then a saved former one, then a plain fallback', () => {
    expect(personName('a', members, former)).toBe('Asha')
    expect(personName('b', members, former)).toBe('Ravi')
    expect(personName('c', members, former)).toBe('Someone who left')
  })
})

describe('your photos (AC-9)', () => {
  const photo = (id: string, sortKey: number, favorite = false) => ({ id, sortKey, favorite })

  it('shows up to 6 hearted photos in album order', () => {
    const photos = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => photo(`p${n}`, n, true))
    photos.push(photo('plain', 0))
    const pick = pickPhotos(photos, null)
    expect(pick.kind).toBe('photos')
    expect(pick.kind === 'photos' && pick.photos.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
  })

  it('shows the cover alone when nothing is hearted', () => {
    const pick = pickPhotos([photo('a', 1), photo('b', 2)], 'b')
    expect(pick.kind === 'cover' && pick.photos[0].id).toBe('b')
  })

  it('links to the album when there are photos but no hearts and no cover', () => {
    expect(pickPhotos([photo('a', 1)], null).kind).toBe('open-album')
    expect(pickPhotos([photo('a', 1)], 'gone').kind).toBe('open-album')
  })

  it('links to adding photos when there are none', () => {
    expect(pickPhotos([], null).kind).toBe('add-photos')
  })
})

describe('ended early (AC-4)', () => {
  it('is true for a hand ended trip whose dates are not over', () => {
    expect(endedEarly({ endDay: '2026-12-26', stageOverride: 'completed' }, '2026-12-22')).toBe(true)
    expect(endedEarly({ endDay: '2026-12-26', stageOverride: 'completed' }, '2026-12-26')).toBe(true)
  })

  it('is false once the dates are over, or when it was not ended by hand', () => {
    expect(endedEarly({ endDay: '2026-12-26', stageOverride: 'completed' }, '2026-12-27')).toBe(false)
    expect(endedEarly({ endDay: '2026-12-26', stageOverride: null }, '2026-12-22')).toBe(false)
  })
})
