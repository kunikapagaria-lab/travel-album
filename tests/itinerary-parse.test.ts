import { describe, expect, it } from 'vitest'
import { clockOf, parseItinerary } from '../src/lib/itinerary-parse.js'

const trip = { startDay: '2026-12-12', endDay: '2026-12-15' }

describe('clock times', () => {
  it('reads common forms and refuses plain numbers', () => {
    expect(clockOf('9 am')).toBe('09:00')
    expect(clockOf('09:30')).toBe('09:30')
    expect(clockOf('2.15 pm')).toBe('14:15')
    expect(clockOf('12 am')).toBe('00:00')
    expect(clockOf('3')).toBeNull()
  })
})

describe('reading an itinerary (spec 0020)', () => {
  it('puts items on the days named "Day n"', () => {
    const r = parseItinerary(
      `Goa Trip Itinerary
Day 1 - Arrival
09:00 AM - Breakfast at Artjuna
11:00 - 13:30 Visit Fort Aguada
• Sunset at Chapora
Day 2: Beach day
8 am Swim at Ashwem`,
      trip,
    )
    expect(r.items).toEqual([
      { day: '2026-12-12', startTime: '09:00', endTime: null, title: 'Breakfast at Artjuna', notes: '' },
      { day: '2026-12-12', startTime: '11:00', endTime: '13:30', title: 'Visit Fort Aguada', notes: '' },
      { day: '2026-12-12', startTime: null, endTime: null, title: 'Sunset at Chapora', notes: '' },
      { day: '2026-12-13', startTime: '08:00', endTime: null, title: 'Swim at Ashwem', notes: '' },
    ])
  })
  it('opens days from dates and takes a time written "at"', () => {
    const r = parseItinerary(`Saturday, 12 December 2026\nLunch at 1 pm\nSun 13 Dec\nCheck out\nPage 2 of 3`, trip)
    expect(r.items.map((i) => [i.day, i.startTime, i.title])).toEqual([
      ['2026-12-12', '13:00', 'Lunch'],
      ['2026-12-13', null, 'Check out'],
    ])
  })
  it('drops days outside the trip and joins wrapped lines', () => {
    const r = parseItinerary(`Day 9\nSomething\nDay 3\nWalk the old town\nwith a guide\n10:00 Market`, trip)
    expect(r.skipped).toBe(1)
    expect(r.items).toHaveLength(2)
    expect(r.items[0]).toMatchObject({ day: '2026-12-14', title: 'Walk the old town', notes: 'with a guide' })
    expect(r.items[1]).toMatchObject({ startTime: '10:00', title: 'Market' })
  })
  it('does not turn a sentence with a date into a day', () => {
    const r = parseItinerary(`Day 1\nBooked the villa on 12 Dec for the whole group of friends`, trip)
    expect(r.items).toHaveLength(1)
  })
})
