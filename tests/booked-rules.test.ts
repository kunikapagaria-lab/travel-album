import { describe, expect, it } from 'vitest'
import { bookedByCategory, bookedTotal, plannedTotal } from '../src/lib/booked-rules.js'

describe('booked and planned (spec 0015, AC-11 as amended)', () => {
  const bookings = [
    { type: 'flight' as const, price: '5400.00' },
    { type: 'train' as const, price: '650.50' },
    { type: 'hotel' as const, price: '8000.00' },
    { type: 'event' as const, price: null },
    { type: 'other' as const, price: '0.00' },
  ]

  it('sums booking prices into budget categories, leaving out empty ones', () => {
    expect(bookedByCategory(bookings)).toEqual({ travel: '6050.50', stay: '8000.00' })
  })

  it('totals booking prices, or null with none', () => {
    expect(bookedTotal(bookings)).toBe('14050.50')
    expect(bookedTotal([{ price: null }, { price: '0.00' }])).toBeNull()
  })

  it('totals plan item costs, ignoring zero and empty', () => {
    expect(
      plannedTotal([
        { estimatedCost: '500.00' },
        { estimatedCost: '2400.00' },
        { estimatedCost: '0.00' },
        { estimatedCost: null },
      ]),
    ).toBe('2900.00')
    expect(plannedTotal([])).toBeNull()
  })
})
