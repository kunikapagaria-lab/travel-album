import { describe, expect, it } from 'vitest'
import { findDates, findTimes, parseTicket, parseTicketSegments } from '../src/lib/ticket-parse.js'

describe('reading dates and times (spec 0019)', () => {
  it('reads the common ways of writing a date', () => {
    const days = findDates('12 Dec 2026 | 13-Jan-27 | Dec 14, 2026 | 15/12/2026 | 2026-12-16 | Sat 17 Dec', 2026).map(
      (d) => d.value,
    )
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
      type: 'flight',
      reference: 'K9S0SL',
      fromName: 'Hyderabad',
      toName: 'Kolkata',
      startDay: '2026-11-06',
      startTime: '06:10',
      endTime: '08:10',
      seat: '12A',
      price: '4250',
      provider: 'IndiGo',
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
    expect(f).toMatchObject({
      type: 'train',
      reference: '4521367890',
      fromName: 'MUMBAI CSMT',
      toName: 'MADGAON',
      startDay: '2026-12-14',
      startTime: '07:10',
      endTime: '18:45',
      seat: '34',
    })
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
    expect(f).toMatchObject({
      type: 'hotel',
      reference: '3948571620',
      fromName: 'Sea View Resort Kochi',
      startDay: '2026-12-11',
      startTime: '14:00',
      endDay: '2026-12-15',
      endTime: '11:00',
      provider: 'Booking.com',
    })
    expect(f.details).toMatchObject({ guests: '2', roomType: 'Deluxe Double' })
  })
  it('finds nothing in unrelated text', () => {
    const f = parseTicket('Meeting notes about the garden', 2026)
    expect(f.type).toBe('other')
    expect(f.reference).toBeUndefined()
    expect(f.startDay).toBeUndefined()
  })
})

/** Layouts of real tickets (an airline e-ticket receipt with four flights, an IRCTC reservation slip), with made-up details. */
describe('real ticket layouts', () => {
  const receipt = `Electronic ticket receipt
Ms Asha Rao Etihad reference 7ABC2D
Ticket number 607 1234567890
Date of issue 04 Aug 2026
15 Oct 15 Oct 14 Nov 15 Nov
EY 62 EY 220 EY 223 EY 61
LHR AUH CCU AUH LHR
EY 62 • Etihad Airways
Fare type Value
London Abu Dhabi
Seat -
LHR AUH
Cabin 7kg
09:30 07h 05m • Nonstop 19:35 Checked 30kg
15 Oct 2026 Airbus A380-800 15 Oct 2026
Heathrow Zayed International Airport
Terminal 4 Terminal A Status CONFIRMED
EY 220 • Etihad Airways
Abu Dhabi Kolkata
AUH CCU
20:30 04h 55m • Nonstop 02:55 Checked 30kg
15 Oct 2026 Airbus A321Neo 16 Oct 2026
Terminal A Status CONFIRMED
Total Amount GBP 740.59`
  it('makes a booking for each flight, sharing the reference and not using the issue date', () => {
    const f = parseTicketSegments(receipt, 2026)
    expect(f).toHaveLength(2)
    expect(f[0]).toMatchObject({
      reference: '7ABC2D',
      startDay: '2026-10-15',
      startTime: '09:30',
      endTime: '19:35',
      fromName: 'London Heathrow',
      toName: 'Abu Dhabi',
      details: { flightNumber: 'EY 62', airline: 'Etihad', fromTerminal: '4', toTerminal: 'A' },
    })
    expect(f[1]).toMatchObject({
      startDay: '2026-10-15',
      startTime: '20:30',
      endDay: '2026-10-16',
      endTime: '02:55',
      fromName: 'Abu Dhabi',
      toName: 'Kolkata',
    })
  })

  const slip = `Electronic Reservation Slip (ERS) -Normal User
Booked From To
HOWRAH JN (HWH) HOWRAH JN (HWH) BIKANER JN (BKN)
Start Date* 16-Nov-2026 Departure* 23:30 16-Nov-2026 Arrival* 06:15 18-Nov-2026
PNR Train No./Name Class
6100000001 22307 / HWH BKN EXPRESS THIRD AC (3A)
Quota Distance Booking Date
GENERAL (GN) 1882 KM 17-Sept-2026 08:02:15 HRS
Passenger Details
1. A PERSON 53 F CNF /B3 /57 /LOWER CNF /B3 /57 /LOWER
2. B PERSON 30 M CNF /B3 /63 /SIDE LOWER CNF /B3 /63 /SIDE LOWER
Total Fare (all inclusive) ₹ 12,386.30
Beware of fraudulent customer care. Mail to: etickets@irctc.co.in
Supplier GGM (IT), IRCTC`
  it('reads an IRCTC slip: stations, train, class, berths and fare', () => {
    const [t] = parseTicketSegments(slip, 2026)
    expect(t).toMatchObject({
      type: 'train',
      reference: '6100000001',
      provider: 'IRCTC',
      startDay: '2026-11-16',
      startTime: '23:30',
      endDay: '2026-11-18',
      endTime: '06:15',
      fromName: 'Howrah Jn',
      toName: 'Bikaner Jn',
      seat: '57, 63',
      price: '12386.30',
      details: { trainNumber: '22307', trainName: 'HWH BKN EXPRESS', travelClass: '3A', coach: 'B3' },
    })
  })
  it('reads a slip that went through the photo reader (blank lines, no IRCTC word)', () => {
    const [t] = parseTicketSegments(
      `Electronic Reservation Slip (ERS) -Normal User\n\nBooked From From To\n\nHOWRAH JN (HWH) HOWRAH JN (HWH) BIKANER JN (BKN)\nStart Date* 16-Nov-2026 Departure* 23:30 16-Nov-2026 Arrival* 06:15 18-Nov-2026\n\nPNR Train No./Name Class\n6100000001 22307 / HWH BKN EXPRESS THIRD AC (3A)\n1. APERSON 53 F CNF /B3 /57 /LOWER`,
      2026,
    )
    expect(t).toMatchObject({
      type: 'train',
      fromName: 'Howrah Jn',
      toName: 'Bikaner Jn',
      reference: '6100000001',
      seat: '57',
    })
  })
  it('reads "15 Oct 15 Nov" as days and months, not a two digit year', () => {
    expect(findDates('15 Oct 15 Oct 14 Nov', 2026).map((d) => d.value)).toEqual([
      '2026-10-15',
      '2026-10-15',
      '2026-11-14',
    ])
  })
})
