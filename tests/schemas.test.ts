import { describe, expect, it } from 'vitest'
import type { PrivacyMap } from '../shared/privacy.js'
import { attachmentDoc, bookingDoc, contactDoc, itemDoc, itemInsideTrip, tripDoc } from '../shared/schema/index.js'
import { makeBooking, makeContact, makeItem, makeTrip, OWNER } from './fixtures.js'

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.path.join('.'))

describe('AC-1: Release 1 schemas accept good documents', () => {
  it('accepts a trip, item, booking of every type, attachment and contact', () => {
    const trip = makeTrip()
    expect(tripDoc.safeParse(trip).success).toBe(true)
    expect(itemDoc.safeParse(makeItem(trip)).success).toBe(true)
    expect(contactDoc.safeParse(makeContact(trip)).success).toBe(true)
    for (const type of ['flight', 'train', 'bus', 'hotel', 'car_rental', 'event', 'other'] as const) {
      const r = bookingDoc.safeParse(makeBooking(trip, { type, details: {} } as never))
      expect(r.success, `${type}: ${issues(r)}`).toBe(true)
    }
    const id = '0192f3a4-5b6c-7d8e-9f01-23456789abcd'
    expect(
      attachmentDoc.safeParse({
        _id: id,
        tripId: trip._id,
        parent: { kind: 'trip' },
        r2Key: `trips/${trip._id}/${id}`,
        fileName: 'visa.pdf',
        contentType: 'application/pdf',
        size: 1000,
        createdAt: trip.createdAt,
        createdBy: OWNER,
      }).success,
    ).toBe(true)
  })
})

describe('AC-1: Release 1 schemas reject broken documents', () => {
  const trip = makeTrip()

  it('rejects a bad day and an end day before the start day', () => {
    expect(issues(tripDoc.safeParse({ ...trip, startDay: '20-12-2026' }))).toContain('startDay')
    expect(issues(tripDoc.safeParse({ ...trip, startDay: '2026-02-30' }))).toContain('startDay')
    expect(issues(tripDoc.safeParse({ ...trip, endDay: '2026-12-19' }))).toContain('endDay')
  })

  it('rejects a trip longer than 60 days, two owners, and day details outside the dates', () => {
    expect(issues(tripDoc.safeParse({ ...trip, endDay: '2027-03-01' }))).toContain('endDay')
    const twoOwners = trip.members.map((m) => ({ ...m, role: 'owner' as const }))
    expect(issues(tripDoc.safeParse({ ...trip, members: twoOwners }))).toContain('members')
    expect(issues(tripDoc.safeParse({ ...trip, days: { '2027-01-01': { title: 'x' } } }))).toContain('days.2027-01-01')
  })

  it('rejects a startAt whose India date is not the start day', () => {
    // 18:30 UTC on the 20th is 00:00 on the 21st in India.
    const bad = makeItem(trip, { startDay: '2026-12-20', startAt: '2026-12-20T18:30:00.000Z' })
    expect(issues(itemDoc.safeParse(bad))).toContain('startAt')
    const good = makeItem(trip, { startDay: '2026-12-21', startAt: '2026-12-20T18:30:00.000Z' })
    expect(itemDoc.safeParse(good).success).toBe(true)
  })

  it('rejects endAt without startAt, endAt on the wrong day, and endDay equal to startDay', () => {
    expect(issues(itemDoc.safeParse(makeItem(trip, { endAt: '2026-12-21T05:00:00.000Z' })))).toContain('endAt')
    const wrongDay = makeItem(trip, { startAt: '2026-12-21T03:00:00.000Z', endAt: '2026-12-22T03:00:00.000Z' })
    expect(issues(itemDoc.safeParse(wrongDay))).toContain('endAt')
    expect(issues(itemDoc.safeParse(makeItem(trip, { endDay: '2026-12-21' })))).toContain('endDay')
  })

  it('rejects a Not scheduled item that still has times', () => {
    expect(
      issues(itemDoc.safeParse(makeItem(trip, { startDay: null, startAt: '2026-12-21T03:00:00.000Z' }))),
    ).toContain('startAt')
  })

  it('rejects an item day outside the trip dates', () => {
    expect(itemInsideTrip(makeItem(trip, { startDay: '2026-12-26' }), trip)).toBe(false)
    expect(itemInsideTrip(makeItem(trip, { startDay: '2026-12-24', endDay: '2026-12-26' }), trip)).toBe(false)
    expect(itemInsideTrip(makeItem(trip, { startDay: null }), trip)).toBe(true)
  })

  it('rejects money that is not canonical, a currency outside the list, and a bad phone', () => {
    for (const price of ['100', '100.5', '1.234', '-5.00']) {
      expect(issues(bookingDoc.safeParse(makeBooking(trip, { price })))).toContain('price')
    }
    expect(issues(tripDoc.safeParse({ ...trip, currency: 'BRL' }))).toContain('currency')
    expect(issues(contactDoc.safeParse(makeContact(trip, { phone: '9876543210' })))).toContain('phone')
  })

  it('rejects an unknown booking type and text over its cap', () => {
    expect(bookingDoc.safeParse(makeBooking(trip, { type: 'rocket' } as never)).success).toBe(false)
    expect(issues(itemDoc.safeParse(makeItem(trip, { title: 'x'.repeat(121) })))).toContain('title')
    expect(issues(itemDoc.safeParse(makeItem(trip, { notes: 'x'.repeat(5001) })))).toContain('notes')
  })
})

describe('AC-4: every field needs a privacy level (checked by the compiler)', () => {
  it('fails the typecheck when a key is missing or extra', () => {
    type Doc = { a: string; b?: number }
    const complete = { a: 'public', b: 'group' } as const satisfies PrivacyMap<Doc>
    // @ts-expect-error b has no privacy level
    const missing = { a: 'public' } as const satisfies PrivacyMap<Doc>
    // @ts-expect-error c is not a field of Doc
    const extra = { a: 'public', b: 'group', c: 'group' } as const satisfies PrivacyMap<Doc>
    expect([complete, missing, extra]).toHaveLength(3)
  })
})
