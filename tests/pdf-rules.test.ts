import { describe, expect, it } from 'vitest'
import { toPublicItinerary } from '../server/public/itinerary.js'
import { buildPdfDocument, fontFor, madeOnText, pdfFileName, textRuns, undrawableText } from '../src/lib/pdf-rules.js'
import type { PublicItinerary } from '../shared/schema/shared-itinerary.js'
import { makeBooking, makeContact, makeItem, makeTrip } from './fixtures.js'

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
const walk = makeItem(trip, { startAt: '2026-12-21T03:00:00.000Z' })
const hidden = makeItem(trip, { title: 'Secret surprise' })
const flight = makeBooking(trip)
makeContact(trip)

function preview(showCosts: boolean): PublicItinerary {
  return toPublicItinerary(trip, [walk, hidden], [flight], {
    hiddenItemIds: [hidden._id],
    hiddenBookingIds: [],
    showCosts,
  })
}

/** Every piece of text in a document, the way a reader would see it. */
function textOf(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (Array.isArray(node)) return node.flatMap(textOf)
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    return [...textOf(o.text), ...textOf(o.stack), ...textOf(o.columns)]
  }
  return []
}

const money = (amount: string, currency: string) => `${currency} ${Number(amount)}`
const MADE = { madeOn: '2026-12-19', formatMoney: money }

describe('AC-2, AC-5, AC-6, AC-8: what the PDF shows', () => {
  it('shows the trip header, the shown entries and not the hidden ones', () => {
    const text = textOf(buildPdfDocument(preview(false), MADE).content).join('\n')
    expect(text).toContain(trip.name)
    expect(text).toContain('Tea garden walk')
    expect(text).toContain('Go before 7 am')
    expect(text).toContain('Flight: Bengaluru airport to Kochi airport')
    expect(text).not.toContain('Secret surprise')
  })

  it('puts the cover photo and its credit in the header only when a cover is given', () => {
    const without = buildPdfDocument(preview(false), MADE)
    expect(textOf(without.content).join('\n')).not.toContain('Photo:')
    expect(without.images).toBeUndefined()
    const withCover = buildPdfDocument(preview(false), { ...MADE, coverDataUrl: 'data:image/jpeg;base64,AA==' })
    expect(textOf(withCover.content).join('\n')).toContain('Photo: A. Photographer on Unsplash')
    expect(withCover.images).toEqual({ cover: 'data:image/jpeg;base64,AA==' })
  })

  it('shows a rough cost only when the preview carries one', () => {
    expect(textOf(buildPdfDocument(preview(false), MADE).content).join('\n')).not.toContain('About')
    expect(textOf(buildPdfDocument(preview(true), MADE).content).join('\n')).toContain('About INR 1500')
  })

  it('keeps every day heading with its first entry and never splits an entry', () => {
    const doc = buildPdfDocument(preview(false), MADE)
    const days = (doc.content as { unbreakable?: boolean; stack?: unknown[] }[]).filter((c) => c.stack?.length === 2)
    expect(days.length).toBeGreaterThan(0)
    for (const d of days) expect(d.unbreakable).toBe(true)
  })

  it('is A4 portrait with body text of at least 10.5 points', () => {
    const doc = buildPdfDocument(preview(false), MADE)
    expect(doc.pageSize).toBe('A4')
    expect(doc.pageOrientation).toBe('portrait')
    expect((doc.defaultStyle as { fontSize: number }).fontSize).toBeGreaterThanOrEqual(10.5)
  })
})

describe('AC-7: nothing private reaches the file', () => {
  it('has none of the private values from the trip, its bookings or its contacts', () => {
    const doc = buildPdfDocument(preview(true), { ...MADE, coverDataUrl: 'data:image/jpeg;base64,AA==' })
    const everything = JSON.stringify([doc.content, doc.info, doc.images ? 'img' : '']) + textOf(doc.content).join('\n')
    for (const secret of [
      'PNRX7Q',
      '14C',
      '5400',
      'IndiGo',
      '6E 123',
      'Web check in done',
      '+919876',
      'Ravi driver',
      '12 Private Villa Road',
      'Guide phone',
      'KIA Road',
      '10.07',
      '77.2',
    ]) {
      expect(everything, `leaked ${secret}`).not.toContain(secret)
    }
  })
})

describe('AC-9: the footer', () => {
  it('says who made it, the India time date and the page', () => {
    const footer = buildPdfDocument(preview(false), MADE).footer as (p: number, n: number) => unknown
    const text = textOf(footer(2, 3)).join(' | ')
    expect(text).toContain('Made with Trip Album')
    expect(text).toContain(madeOnText('2026-12-19'))
    expect(text).toContain('Page 2 of 3')
  })

  it('writes the made date with its year', () => {
    expect(madeOnText('2026-12-19')).toBe('Sat 19 Dec 2026')
  })
})

describe('AC-11: fonts by script', () => {
  it('draws Devanagari in its own font and everything else in Latin', () => {
    expect(fontFor('क'.codePointAt(0)!)).toBe('Deva')
    expect(fontFor('₹'.codePointAt(0)!)).toBe('Deva')
    expect(fontFor('a'.codePointAt(0)!)).toBe('Latin')
    expect(fontFor(','.codePointAt(0)!)).toBe('Latin')
    expect(fontFor('த'.codePointAt(0)!)).toBeNull()
    expect(fontFor('😀'.codePointAt(0)!)).toBeNull()
  })

  it('splits a mixed line into runs, keeping punctuation and spaces in Latin', () => {
    expect(textRuns('Day 1 नमस्ते, tea')).toEqual([
      { text: 'Day 1 ', font: 'Latin' },
      { text: 'नमस्ते', font: 'Deva' },
      { text: ', tea', font: 'Latin' },
    ])
    expect(textRuns('')).toEqual([])
  })

  it('keeps a joiner inside the Hindi word it belongs to', () => {
    const runs = textRuns('क‍ष')
    expect(runs).toEqual([{ text: 'क‍ष', font: 'Deva' }])
  })

  it('leaves a letter no font has in a Latin run, where it shows as a box', () => {
    expect(textRuns('a த b')).toEqual([{ text: 'a த b', font: 'Latin' }])
  })
})

describe('the file name', () => {
  it('is the trip name in plain letters', () => {
    expect(pdfFileName('Kerala trip')).toBe('kerala-trip-itinerary.pdf')
    expect(pdfFileName('  Café & Hills!! ')).toBe('cafe-hills-itinerary.pdf')
  })

  it('falls back when the name has no plain letters', () => {
    expect(pdfFileName('केरल यात्रा')).toBe('trip-itinerary.pdf')
    expect(pdfFileName('')).toBe('trip-itinerary.pdf')
  })

  it('stays short', () => {
    expect(pdfFileName('a'.repeat(200)).length).toBeLessThanOrEqual(60 + '-itinerary.pdf'.length)
  })
})

describe('AC-11: warning about text the fonts cannot draw', () => {
  const plain = preview(false)

  it('finds nothing in English and Hindi text', () => {
    expect(undrawableText(plain)).toEqual([])
    const hindi = { ...plain, trip: { ...plain.trip, name: 'केरल यात्रा ₹ — “Kerala”' } }
    expect(undrawableText(hindi)).toEqual([])
  })

  it('names the entries, days and header that hold other scripts or emoji', () => {
    const tamil = {
      ...plain,
      trip: { ...plain.trip, destinations: ['மூணார்'] },
      days: plain.days.map((d, i) => ({
        ...d,
        title: i === 0 ? 'Day out 😀' : d.title,
        entries: d.entries.map((e) => (e.kind === 'item' ? { ...e, title: 'தேயிலை நடை' } : e)),
      })),
    }
    const found = undrawableText(tamil)
    expect(found).toContain('The trip name or places')
    expect(found).toContain('Day 1 title')
    expect(found).toContain('தேயிலை நடை')
    expect(new Set(found).size).toBe(found.length)
  })
})
