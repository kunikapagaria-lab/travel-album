import { describe, expect, it } from 'vitest'
import { monthCells, pickDay, shiftMonth } from '../src/lib/date-range.js'
import { tripName } from '../shared/schema/trip-api.js'

describe('trip calendar rules', () => {
  const empty = { start: '', end: '' }
  it('takes the start, then the end', () => {
    const a = pickDay(empty, '2026-12-10')
    expect(a).toEqual({ start: '2026-12-10', end: '' })
    expect(pickDay(a, '2026-12-14')).toEqual({ start: '2026-12-10', end: '2026-12-14' })
    expect(pickDay(a, '2026-12-10')).toEqual({ start: '2026-12-10', end: '2026-12-10' })
  })
  it('starts again on an earlier day, after a full range, or past the longest trip', () => {
    const a = { start: '2026-12-10', end: '' }
    expect(pickDay(a, '2026-12-01')).toEqual({ start: '2026-12-01', end: '' })
    expect(pickDay({ start: '2026-12-10', end: '2026-12-14' }, '2026-12-20')).toEqual({ start: '2026-12-20', end: '' })
    expect(pickDay(a, '2027-06-01')).toEqual({ start: '2027-06-01', end: '' })
  })
  it('lays a month out from Monday and moves across years', () => {
    const cells = monthCells('2026-12')
    expect(cells.slice(0, 2)).toEqual([null, '2026-12-01'])
    expect(cells.filter(Boolean)).toHaveLength(31)
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('trip names', () => {
  it('start with a capital, leaving the rest as typed', () => {
    expect(tripName.parse('  kerala with friends ')).toBe('Kerala with friends')
    expect(tripName.parse('iPhone trip')).toBe('IPhone trip')
    expect(tripName.parse('Goa')).toBe('Goa')
    expect(tripName.parse('2 days in goa')).toBe('2 days in goa')
  })
})
