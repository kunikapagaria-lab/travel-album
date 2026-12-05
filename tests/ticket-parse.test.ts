import { describe, expect, it } from 'vitest'
import { findDates, findTimes, parseTicket } from '../src/lib/ticket-parse.js'

describe('reading dates and times (spec 0019)', () => {
  it('reads the common ways of writing a date', () => {
    const days = findDates('12 Dec 2026 | 13-Jan-27 | Dec 14, 2026 | 15/12/2026 | 2026-12-16 | Sat 17 Dec', 2026).map((d) => d.value)
    expect(days).toEqual(['2026-12-12', '2027-01-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'])
  })
  it('reads 24 hour and am/pm times, not prices', () => {
    expect(findTimes('06:10, 8:45 PM, 12.30 pm, Rs 4,250.50').map((t) => t.value)).toEqual(['06:10', '20:45', '12:30'])
  })
})

describe('reading a ticket', () => {
  it('fills a flight', () => {
    const f = parseTicket(
      `IndiGo Boarding Pass
PNR: K9S0SL
Flight 6E 6454   HYD - CCU
Departure 06 Nov 2026 06:10   Terminal 1   Gate 24
Arrival 06 Nov 2026 08:10
Seat 12A  Economy
Total fare INR 4,250`,
      2026,
    )
    expect(f).toMatchObject({
      type: 'flight', reference: 'K9S0SL', fromName: 'Hyderabad', toName: 'Kolkata', startDay: '2026-11-06', startTime: '06:10', endTime: '08:10', seat: '12A', price: '4250', provider: 'IndiGo',
      details: { flightNumber: '6E 6454', airline: 'IndiGo', fromTerminal: '1', gate: '24', cabinClass: 'Economy' },
    })
    expect(f.endDay).toBeUndefined()
  })
  it('fills a train from an IRCTC style slip', () => {
    const f = parseTicket(
      `IRCTC E-Ticket  PNR No: 4521367890
Train No / Name: 10103 / MANDOVI EXPRESS   Class: 3A  Coach: B2  Berth: 34
From: MUMBAI CSMT
To: MADGAON
Date of Journey: 14-Dec-2026  Departure 07:10  Arrival 18:45`,
      2026,
    )
    expect(f).toMatchObject({ type: 'train', reference: '4521367890', fromName: 'MUMBAI CSMT', toName: 'MADGAON', startDay: '2026-12-14', startTime: '07:10', endTime: '18:45', seat: '34' })
    expect(f.details).toMatchObject({ trainNumber: '10103', coach: 'B2', travelClass: '3A' })
  })
  it('fills a hotel stay', () => {
    const f = parseTicket(
      `Booking.com
Confirmation number: 3948571620
Sea View Resort Kochi
Check-in: Fri 11 Dec 2026 from 14:00
Check-out: Tue 15 Dec 2026 until 11:00
Guests: 2   Room type: Deluxe Double`,
      2026,
    )
    expect(f).toMatchObject({ type: 'hotel', reference: '3948571620', fromName: 'Sea View Resort Kochi', startDay: '2026-12-11', startTime: '14:00', endDay: '2026-12-15', endTime: '11:00', provider: 'Booking.com' })
    expect(f.details).toMatchObject({ guests: '2', roomType: 'Deluxe Double' })
  })
  it('finds nothing in unrelated text', () => {
    const f = parseTicket('Meeting notes about the garden', 2026)
    expect(f.type).toBe('other')
    expect(f.reference).toBeUndefined()
    expect(f.startDay).toBeUndefined()
  })
})
