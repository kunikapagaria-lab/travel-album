import { describe, expect, it } from 'vitest'
import {
  checkReading,
  itineraryPrompt,
  modelReply,
  readItineraryInput,
  redactItineraryText,
} from '../shared/itinerary-read.js'

const trip = { startDay: '2026-12-12', endDay: '2026-12-14' }

describe('text sent to the reader', () => {
  const text = `Dear Ms. Asha ,
Greetings from the team!
Total (INR)
1,42,500 /-
PAX TRIP ID
6 Adults, 1 Child (1y) 4333912
Hotels / Accommodations
1st 2nd Nights at
Hillton
Check-in on 12th December
Pine View Resort
Day Wise Itinerary
Check in to the hotel and freshen up.
Inclusions/Exclusions
Pickup and Drop
Bank Account Details
Account Number: 123456789012
UPI ID: agent@upi
Your Holiday Consultant
Ravi Kumar
+91-9876543210
help@example.com`

  it("drops the traveller's own and payment lines", () => {
    const out = redactItineraryText(text)
    for (const gone of ['Dear Ms', 'Greetings', 'Adults', '4333912', 'Account Number', 'agent@upi', 'Bank Account'])
      expect(out).not.toContain(gone)
  })
  it('keeps the plan, hotels, prices and business contacts that fill the other pages', () => {
    const out = redactItineraryText(text)
    for (const kept of [
      'Pine View Resort',
      'Check in to the hotel',
      '1,42,500',
      'Ravi Kumar',
      '+91-9876543210',
      'help@example.com',
    ])
      expect(out).toContain(kept)
  })
  it('keeps the small print, where the exclusions and notes are', () => {
    expect(redactItineraryText(text)).toContain('Pickup and Drop')
  })
})

describe('checking the reader answer', () => {
  const source = 'Check in at Pine View Resort in Hillton. Visit Tiger Falls. Evening at the riverside.'
  const reply = modelReply.parse({
    days: [
      {
        day: '2026-12-12',
        title: 'Plains to Hillton',
        items: [
          {
            title: 'Check-in at Pine View Resort',
            startTime: '14:00',
            endTime: '13:00',
            place: 'Pine View Resort, Hillton',
          },
          { title: 'Visit Tiger Falls', place: 'Tiger Falls, Hillton', notes: 'A short walk.' },
          { title: 'Visit Ghost Temple', place: 'Ghost Temple, Hillton' },
        ],
      },
      { day: '2026-12-20', items: [{ title: 'Far away', place: null }] },
    ],
  })
  const r = checkReading(reply, source, trip)

  it('keeps a place only when its name is in the file', () => {
    expect(r.items.map((i) => i.place)).toEqual(['Pine View Resort, Hillton', 'Tiger Falls, Hillton', null])
  })
  it('leaves out days outside the trip and counts them', () => {
    expect(r.items.every((i) => i.day === '2026-12-12')).toBe(true)
    expect(r.skipped).toBe(1)
  })
  it('keeps the day title and sensible times only', () => {
    expect(r.dayTitles).toEqual({ '2026-12-12': 'Plains to Hillton' })
    expect(r.items[0]).toMatchObject({ startTime: '14:00', endTime: null })
  })
  it('forgives a wrong type and drops an empty title', () => {
    const odd = modelReply.parse({
      days: [
        {
          day: '2026-12-13',
          items: [
            { title: ' ', place: 5 },
            { title: 'Walk', startTime: 'soon', place: 5 },
          ],
        },
      ],
    })
    expect(checkReading(odd, source, trip).items).toEqual([
      { day: '2026-12-13', startTime: null, endTime: null, title: 'Walk', notes: '', place: null },
    ])
  })
})

describe('the request', () => {
  it('needs text and trip days', () => {
    expect(readItineraryInput.safeParse({ text: 'short', startDay: '2026-12-12', endDay: '2026-12-14' }).success).toBe(
      false,
    )
    expect(
      readItineraryInput.safeParse({ text: 'x'.repeat(30), startDay: '2026-12-12', endDay: '2026-12-14' }).success,
    ).toBe(true)
  })
  it('tells the reader the trip dates', () => {
    expect(itineraryPrompt(trip, 'text')).toContain('"Day 1" is 2026-12-12')
  })
})

describe('bookings, contacts and the budget from the reader', () => {
  const source = `Pine View Resort Hillton. Check-in on 12th December. 2 nights. Super Deluxe Room.
Hotel price 24,000. Tempo Traveller 12 seater. Your consultant Ravi Kumar +91-98765 43210.
Total 1,42,500 /-. Confirmation ABC123.`
  const reply = modelReply.parse({
    days: [],
    bookings: [
      {
        type: 'hotel',
        title: 'Pine View Resort',
        startDay: '2026-12-12',
        endDay: '2026-12-14',
        place: 'Pine View Resort, Hillton',
        price: 24000,
        reference: 'ABC123',
        details: { roomType: 'Super Deluxe Room', guests: 4, wifi: 'yes' },
      },
      {
        type: 'car_rental',
        title: 'Tempo Traveller',
        startDay: '2026-12-12',
        endDay: '2026-12-12',
        reference: 'NOPE999',
        price: 99999,
        details: { carModel: 'Tempo Traveller (12 seater)' },
      },
      { type: 'spaceship', title: 'Odd', startDay: 'soon' },
    ],
    contacts: [
      { name: 'Ravi Kumar', role: 'other', phone: '+919876543210' },
      { name: 'Made Up', role: 'driver', phone: '+911111111111' },
    ],
    todos: ['Carry a valid photo ID', 'carry a valid photo id', ' '],
    packing: [{ text: 'Warm jacket', section: 'Clothes' }],
    budgetTotal: 142500,
  })
  const r = checkReading(reply, source, trip)

  it('keeps a booking with its dates, place, price and known detail fields', () => {
    expect(r.bookings[0]).toMatchObject({
      type: 'hotel',
      title: 'Pine View Resort',
      startDay: '2026-12-12',
      endDay: '2026-12-14',
      place: 'Pine View Resort, Hillton',
      price: '24000.00',
      reference: 'ABC123',
      details: { roomType: 'Super Deluxe Room', guests: 4 },
    })
  })
  it('drops a reference, price or end day the file does not support, and a booking with no date', () => {
    expect(r.bookings[1]).toMatchObject({ reference: null, price: null, endDay: null })
    expect(r.bookings.map((b) => b.title)).toEqual(['Pine View Resort', 'Tempo Traveller'])
  })
  it('keeps a phone number only when it is written in the file, in E.164', () => {
    expect(r.contacts).toEqual([
      { name: 'Ravi Kumar', role: 'other', phone: '+919876543210', notes: '', bookingTitle: null },
    ])
  })
  it('keeps the budget total only when it is in the file', () => {
    expect(r.budgetTotal).toBe('142500.00')
    expect(checkReading({ ...reply, budgetTotal: 777777 }, source, trip).budgetTotal).toBeNull()
  })
  it('lists to dos once and packing with its section', () => {
    expect(r.todos).toEqual(['Carry a valid photo ID'])
    expect(r.packing).toEqual([{ text: 'Warm jacket', section: 'Clothes' }])
  })
})
