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
    expect(r.items[0]).toMatchObject({ day: '2026-12-14', title: 'Walk the old town with a guide' })
    expect(r.items[1]).toMatchObject({ startTime: '10:00', title: 'Market' })
  })
  it('does not turn a sentence with a date into a day', () => {
    const r = parseItinerary(`Day 1\nBooked the villa on 12 Dec for the whole group of friends`, trip)
    expect(r.items).toHaveLength(1)
  })
})

/** The layout of a real tour operator's PDF: "1st Day" tables, a date, the day's name, prose lines, then small print. */
describe('a tour operator itinerary (no times, prose, small print)', () => {
  const op = { startDay: '2026-10-20', endDay: '2026-10-23' }
  const text = `Hotels / Accommodations
Check-in on 20th October
Day Service
1st Day Pathankot to Dharamshala - Transfer and Sightseeing
Tue, 20 Oct
2nd Day Dharamshala to Dalhousie - Transfer
Wed, 21 Oct
Day Wise Itinerary
Tuesday 20th October, 2026
1st
Pathankot to Dharamshala - Transfer and Sightseeing
Day
Arrive at Pathankot Railway Station and meet the driver.
Begin your scenic drive to Dharamshala, surrounded by pine forests and mountain views.
Next, visit the Tibetan Museum and the waterfall. Enjoy the view.
Wednesday 21st October, 2026
2nd
Dharamshala to Dalhousie - Transfer
Day
After breakfast, check out from your hotel in Dharamshala and
proceed towards the picturesque hill station of Dalhousie.
Later, explore the Mall Road, including Gandhi Chowk and
Subhash Chowk.
Dinner followed by an overnight stay.
Inclusions/Exclusions
Inclusions
Pickup and Drop
Cancellation Policy
Within 14 Days of Departure: 100% of the total trip cost will be deducted.`
  const r = parseItinerary(text, op)
  it('names each day from its heading', () => {
    expect(r.dayTitles).toEqual({
      '2026-10-20': 'Pathankot to Dharamshala - Transfer and Sightseeing',
      '2026-10-21': 'Dharamshala to Dalhousie - Transfer',
    })
  })
  it('makes one item per sentence group, joining wrapped lines', () => {
    expect(r.items.map((i) => [i.day.slice(8), i.title])).toEqual([
      ['20', 'Arrive at Pathankot Railway Station and meet the driver'],
      ['20', 'Begin your scenic drive to Dharamshala, surrounded by pine forests and mountain views'],
      ['20', 'Next, visit the Tibetan Museum and the waterfall'],
      [
        '21',
        'After breakfast, check out from your hotel in Dharamshala and proceed towards the picturesque hill station of Dalhousie',
      ],
      ['21', 'Later, explore the Mall Road, including Gandhi Chowk and Subhash Chowk'],
      ['21', 'Dinner followed by an overnight stay'],
    ])
    expect(r.items[2]!.notes).toBe('Enjoy the view.')
  })
  it('stops at the small print and ignores a hotel date line', () => {
    expect(r.items.some((i) => /Pickup|Cancellation|Check-in/.test(i.title))).toBe(false)
  })
})
