import { describe, expect, it } from 'vitest'
import { isPublicAt } from '../shared/privacy.js'
import { SNAPSHOT_SOURCES, SOURCE_MAPS, toPublicItinerary } from '../server/public/itinerary.js'
import { makeBooking, makeContact, makeItem, makeTrip, OWNER, EDITOR } from './fixtures.js'

const placePhoto = {
  provider: 'unsplash' as const,
  photoId: 'abc123',
  baseUrl: 'https://images.unsplash.com/photo-abc123',
  color: '#336699',
  width: 4000,
  height: 3000,
  alt: 'Tea hills',
  place: 'Munnar',
  credit: {
    name: 'A. Photographer',
    profileUrl: 'https://unsplash.com/@a',
    photoUrl: 'https://unsplash.com/photos/abc123',
  },
}
const trip = makeTrip({ coverPhoto: placePhoto })
const item = makeItem(trip, { startDay: '2026-12-21', startAt: '2026-12-21T03:00:00.000Z' })
const spanning = makeItem(trip, { title: 'Houseboat', startDay: '2026-12-22', endDay: '2026-12-23', sortKey: 'a1' })
const hidden = makeItem(trip, { title: 'Secret surprise', startDay: '2026-12-21' })
const notScheduled = makeItem(trip, { title: 'Maybe spa', startDay: null })
const flight = makeBooking(trip)
const hotel = makeBooking(trip, {
  type: 'hotel',
  title: 'Hotel',
  startDay: '2026-12-25',
  endDay: '2026-12-27',
  startAt: null,
  endAt: null,
  from: { name: 'Fort House', address: 'Calvetty Road' },
  to: null,
  details: { roomType: 'Deluxe' },
} as never)
const contact = makeContact(trip)

function build(showCosts: boolean) {
  return toPublicItinerary(trip, [item, spanning, hidden, notScheduled], [flight, hotel], {
    hiddenItemIds: [hidden._id],
    hiddenBookingIds: [],
    showCosts,
  })
}

/** Every leaf path of a value, with array indexes dropped and entries labelled by their kind. */
function leaves(value: unknown, path: string[] = [], out: string[][] = []): string[][] {
  if (Array.isArray(value)) {
    value.forEach((v) => leaves(v, path, out))
  } else if (value && typeof value === 'object') {
    const kind = (value as { kind?: string }).kind
    for (const [k, v] of Object.entries(value)) {
      if (k === 'kind') continue
      // The place photo is one public value with its credit, so it counts as a single leaf.
      if (k === 'coverPhoto') {
        out.push([...path, k])
        continue
      }
      if (path.at(-1) === 'entries' && kind) leaves(v, [kind, k], out)
      else leaves(v, [...path, k], out)
    }
  } else {
    out.push(path.filter((p) => p !== 'entries'))
  }
  return out
}

describe('AC-5: public itinerary', () => {
  it('only contains leaves whose source is public', () => {
    for (const showCosts of [false, true]) {
      for (const leaf of leaves(build(showCosts))) {
        const key = leaf.join('.')
        const source = SNAPSHOT_SOURCES[key]
        expect(source, `no source declared for ${key}`).toBeDefined()
        const [coll, docPath] = source!
        expect(isPublicAt(SOURCE_MAPS[coll], docPath, { showCosts }), `${key} is not public`).toBe(true)
      }
    }
  })

  it('never contains private or group values', () => {
    const json = JSON.stringify(build(true))
    const forbidden = [
      flight.reference,
      flight.seat,
      flight.price,
      flight.provider,
      flight.notes,
      flight.title,
      item.notes,
      item.place!.address,
      String(item.place!.lat),
      trip.days['2026-12-21']!.note,
      trip.inviteToken,
      OWNER,
      EDITOR,
      contact.phone,
      contact.name,
      'Calvetty Road',
      'Deluxe',
      hidden.title,
      notScheduled.title,
      trip._id,
      item._id,
    ]
    for (const value of forbidden) expect(json).not.toContain(String(value))
  })

  it('never carries a travel time (spec 0012, AC-12)', () => {
    const timed = makeItem(trip, {
      title: 'Walk',
      startDay: '2026-12-21',
      startAt: '2026-12-21T05:00:00.000Z',
      travelMinutes: 45,
    })
    const train = makeBooking(trip, { startDay: '2026-12-20', travelMinutes: 30 })
    const json = JSON.stringify(
      toPublicItinerary(trip, [timed], [train], { hiddenItemIds: [], hiddenBookingIds: [], showCosts: true }),
    )
    expect(json).not.toContain('travel')
    expect(json).not.toContain('45')
    expect(json).not.toContain('"30"')
  })

  it('carries the trip place photo with its credit, and never an own photo (spec 0024)', () => {
    expect(build(false).trip.coverPhoto).toEqual(placePhoto)
    const none = toPublicItinerary(makeTrip(), [item], [], {
      hiddenItemIds: [],
      hiddenBookingIds: [],
      showCosts: false,
    })
    expect('coverPhoto' in none.trip).toBe(false)
  })

  it('shows costs and currency only when costs are on', () => {
    expect(JSON.stringify(build(false))).not.toContain('1500.00')
    expect(build(false).currency).toBeUndefined()
    expect(JSON.stringify(build(true))).toContain('1500.00')
    expect(build(true).currency).toBe('INR')
  })

  it('places entries: spans on every day, outside dates dropped, timeline order', () => {
    const snap = build(false)
    const day = (d: string) => snap.days.find((x) => x.day === d)!
    expect(snap.days.map((d) => d.day)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ])
    expect(day('2026-12-20').entries).toEqual([
      {
        kind: 'booking',
        type: 'flight',
        startDay: '2026-12-20',
        startAt: flight.startAt,
        endAt: flight.endAt,
        fromName: 'Bengaluru airport',
        toName: 'Kochi airport',
      },
    ])
    expect(day('2026-12-21').title).toBe('Munnar day')
    expect(day('2026-12-21').entries).toEqual([
      {
        kind: 'item',
        title: item.title,
        category: 'Activity',
        startDay: '2026-12-21',
        startAt: item.startAt,
        placeName: 'Kolukkumalai',
        publicTip: 'Go before 7 am',
      },
    ])
    expect(day('2026-12-22').entries.map((e) => e.kind === 'item' && e.title)).toEqual(['Houseboat'])
    expect(day('2026-12-23').entries.map((e) => e.kind === 'item' && e.title)).toEqual(['Houseboat'])
    expect(day('2026-12-25').entries).toHaveLength(1)
  })
})
