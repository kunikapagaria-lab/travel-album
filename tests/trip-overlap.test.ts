import { describe, expect, it } from 'vitest'
import { clashMessage, firstClash, joinClashMessage, tripsClash } from '../shared/trip-overlap.js'

const span = (startDay: string, endDay: string) => ({ startDay, endDay })

describe('tripsClash', () => {
  it('clashes when the days overlap', () => {
    expect(tripsClash(span('2026-12-01', '2026-12-05'), span('2026-12-04', '2026-12-08'))).toBe(true)
    expect(tripsClash(span('2026-12-04', '2026-12-08'), span('2026-12-01', '2026-12-05'))).toBe(true)
  })

  it('clashes when one trip sits inside the other', () => {
    expect(tripsClash(span('2026-12-01', '2026-12-10'), span('2026-12-04', '2026-12-05'))).toBe(true)
    expect(tripsClash(span('2026-12-04', '2026-12-05'), span('2026-12-01', '2026-12-10'))).toBe(true)
  })

  it('allows a trip to start on the day another ends, either way round', () => {
    expect(tripsClash(span('2026-12-01', '2026-12-05'), span('2026-12-05', '2026-12-09'))).toBe(false)
    expect(tripsClash(span('2026-12-05', '2026-12-09'), span('2026-12-01', '2026-12-05'))).toBe(false)
  })

  it('allows trips on different days', () => {
    expect(tripsClash(span('2026-12-01', '2026-12-05'), span('2026-12-06', '2026-12-09'))).toBe(false)
  })

  it('clashes with a one day trip that is inside another trip', () => {
    expect(tripsClash(span('2026-12-03', '2026-12-03'), span('2026-12-01', '2026-12-05'))).toBe(true)
  })

  it('lets a one day trip sit on the day another starts or ends', () => {
    expect(tripsClash(span('2026-12-05', '2026-12-05'), span('2026-12-05', '2026-12-09'))).toBe(false)
    expect(tripsClash(span('2026-12-05', '2026-12-05'), span('2026-12-01', '2026-12-05'))).toBe(false)
  })

  it('clashes two one day trips on the same day, not on different days', () => {
    expect(tripsClash(span('2026-12-05', '2026-12-05'), span('2026-12-05', '2026-12-05'))).toBe(true)
    expect(tripsClash(span('2026-12-05', '2026-12-05'), span('2026-12-06', '2026-12-06'))).toBe(false)
  })
})

describe('firstClash and the messages', () => {
  const others = [
    { name: 'Goa', ...span('2026-11-01', '2026-11-05') },
    { name: 'Chakrata', ...span('2026-12-19', '2026-12-24') },
  ]

  it('finds the trip in the way, or none', () => {
    expect(firstClash(span('2026-12-22', '2026-12-28'), others)?.name).toBe('Chakrata')
    expect(firstClash(span('2026-12-24', '2026-12-28'), others)).toBeNull()
    expect(firstClash(span('2026-12-01', '2026-12-10'), [])).toBeNull()
  })

  it('names the trip in the way and says the end day can be shared', () => {
    const text = clashMessage(others[1]!)
    expect(text).toContain("'Chakrata'")
    expect(text).toContain('start on the day another ends')
  })

  it('names both trips when joining', () => {
    const text = joinClashMessage('Hampi', others[1]!)
    expect(text).toContain("'Hampi'")
    expect(text).toContain("'Chakrata'")
  })
})
