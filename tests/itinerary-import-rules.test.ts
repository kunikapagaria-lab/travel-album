import { describe, expect, it } from 'vitest'
import type { ItineraryReading } from '../shared/itinerary-read.js'
import { bookingInput, buildRows, chunks, packingBySection, type Existing } from '../src/lib/itinerary-import-rules.js'

const reading: ItineraryReading = {
  items: [
    { day: '2026-12-12', startTime: null, endTime: null, title: 'Visit Tiger Falls', notes: '', place: 'Tiger Falls' },
  ],
  dayTitles: {},
  skipped: 0,
  bookings: [
    {
      type: 'hotel',
      title: 'Pine View Resort',
      startDay: '2026-12-12',
      endDay: '2026-12-14',
      startTime: null,
      endTime: null,
      provider: null,
      reference: null,
      place: 'Pine View Resort, Hillton',
      from: null,
      to: null,
      price: '24000.00',
      notes: '2 Triple Sharing',
      details: { roomType: 'Super Deluxe Room' },
    },
  ],
  contacts: [{ name: 'Ravi Kumar', role: 'other', phone: '+919876543210', notes: '', bookingTitle: null }],
  todos: ['Carry a valid photo ID'],
  packing: [
    { text: 'Warm jacket', section: 'Clothes' },
    { text: 'Gloves', section: 'Clothes' },
    { text: 'Torch', section: null },
  ],
  budgetTotal: '142500.00',
}
const none: Existing = { items: [], bookings: [], contacts: [], todos: [], packing: [], budgetTotal: null }
let n = 0
const opts = { isOwner: true, newId: () => `id-${++n}` }

describe('rows to review', () => {
  it('offers everything for a page, all ticked on a new trip', () => {
    const rows = buildRows(reading, none, opts)
    expect(rows.map((r) => r.kind)).toEqual([
      'item',
      'booking',
      'contact',
      'budget',
      'todo',
      'packing',
      'packing',
      'packing',
    ])
    expect(rows.every((r) => r.on && !r.have)).toBe(true)
  })
  it('starts what the trip already has unticked', () => {
    const rows = buildRows(
      reading,
      {
        items: [{ startDay: '2026-12-12', title: 'visit tiger falls' }],
        bookings: [{ type: 'hotel', title: 'Pine View Resort', startDay: '2026-12-12' }],
        contacts: [{ phone: '+919876543210' }],
        todos: [{ text: 'carry a valid photo id' }],
        packing: [{ text: 'Torch' }],
        budgetTotal: '1000.00',
      },
      opts,
    )
    const off = rows.filter((r) => !r.on).map((r) => r.kind)
    expect(off).toEqual(['item', 'booking', 'contact', 'budget', 'todo', 'packing'])
  })
  it('offers the budget only to the owner', () => {
    const kinds = buildRows(reading, none, { ...opts, isOwner: false }).map((r) => r.kind)
    expect(kinds).not.toContain('budget')
  })
})

describe('saving', () => {
  it('turns a hotel into a booking whose one place opens in Maps', () => {
    const b = bookingInput('b1', reading.bookings[0]!, (p) => `maps:${p}`) as Record<string, unknown>
    expect(b).toMatchObject({
      id: 'b1',
      type: 'hotel',
      title: 'Pine View Resort',
      startDay: '2026-12-12',
      endDay: '2026-12-14',
      from: { name: 'Pine View Resort, Hillton', mapsUrl: 'maps:Pine View Resort, Hillton' },
      to: null,
      price: '24000.00',
      details: { roomType: 'Super Deluxe Room' },
    })
  })
  it('groups packing by section and splits long lists', () => {
    expect(packingBySection(reading.packing)).toEqual([
      { section: 'Clothes', texts: ['Warm jacket', 'Gloves'] },
      { section: null, texts: ['Torch'] },
    ])
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})
