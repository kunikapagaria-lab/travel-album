import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { sortKeyBetween } from '../shared/order.js'
import { mapsHref } from '../shared/place.js'
import { createItemInput, patchItemInput, type ItemDoc } from '../shared/schema/index.js'
import { istClockOf, istDayOf, istMoment } from '../shared/time.js'
import {
  applyItemPatch,
  changedItemFields as changedDocFields,
  moveKey,
  newItemDoc,
  toItemView,
} from '../server/domain/items.js'
import { ApiError } from '../server/errors.js'
import {
  backToPlace,
  changedItemFields,
  checkItemForm,
  emptyForm,
  fieldsFromForm,
  formatCost,
  formFromItem,
  layoutPlan,
  moveTargets,
  neighboursAfterMove,
  optimisticKey,
  restoreInput,
} from '../src/lib/plan.js'
import { makeItem, makeTrip, OWNER } from './fixtures.js'

const NOW = '2026-12-01T05:00:00.000Z'
const trip = makeTrip() // 20 to 25 Dec 2026, one category
const untimed = (over: Partial<ItemDoc> = {}) =>
  makeItem(trip, { place: null, estimatedCost: null, startAt: null, ...over })

const errorFields = (fn: () => unknown): Record<string, string> => {
  try {
    fn()
  } catch (e) {
    if (e instanceof ApiError) return e.fields ?? { _: e.message }
    throw e
  }
  throw new Error('expected an ApiError')
}

describe('istMoment and istClockOf (spec 0006 value sourcing)', () => {
  it('turns an India clock time on a day into the exact moment, and back', () => {
    expect(istMoment('2026-12-20', '09:30')).toBe('2026-12-20T04:00:00.000Z')
    expect(istClockOf('2026-12-20T04:00:00.000Z')).toBe('09:30')
  })
  it('keeps late evening on the same India day', () => {
    const late = istMoment('2026-12-20', '23:45')
    expect(late).toBe('2026-12-20T18:15:00.000Z')
    expect(istDayOf(late)).toBe('2026-12-20')
  })
  it('early morning India time is the previous day in UTC but the same India day', () => {
    const early = istMoment('2026-12-21', '01:00')
    expect(early.slice(0, 10)).toBe('2026-12-20')
    expect(istDayOf(early)).toBe('2026-12-21')
  })
})

describe('mapsHref (AC-7)', () => {
  it('uses the pasted link when there is one', () => {
    expect(mapsHref({ name: 'Fort', mapsUrl: 'https://maps.app.goo.gl/abc' })).toBe('https://maps.app.goo.gl/abc')
  })
  it('else searches Google Maps for the name and address', () => {
    expect(mapsHref({ name: 'Chapora Fort', address: 'Vagator, Goa' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Chapora%20Fort%2C%20Vagator%2C%20Goa',
    )
    expect(mapsHref({ name: 'Café & Co', address: '  ' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20%26%20Co',
    )
  })
})

describe('item input schemas (AC-7, AC-12)', () => {
  const base = { id: uuidv7(), title: 'Lunch' }
  it('accepts only https maps links', () => {
    expect(
      createItemInput.safeParse({ ...base, place: { name: 'X', mapsUrl: 'https://maps.google.com/?q=x' } }).success,
    ).toBe(true)
    for (const bad of ['javascript:alert(1)', 'http://maps.google.com', 'ftp://x.y', 'not a link']) {
      expect(createItemInput.safeParse({ ...base, place: { name: 'X', mapsUrl: bad } }).success).toBe(false)
    }
  })
  it('needs a title, and a day before a time or a last day', () => {
    expect(createItemInput.safeParse({ ...base, title: '  ' }).success).toBe(false)
    expect(createItemInput.safeParse({ ...base, startDay: null, startTime: '09:00' }).success).toBe(false)
    expect(createItemInput.safeParse({ ...base, startDay: null, endDay: '2026-12-22' }).success).toBe(false)
    expect(createItemInput.safeParse({ ...base, startDay: '2026-12-22', endDay: '2026-12-22' }).success).toBe(false)
    expect(
      createItemInput.safeParse({ ...base, startDay: '2026-12-22', endDay: '2026-12-24', startTime: '07:15' }).success,
    ).toBe(true)
  })
  it('normalizes a typed cost to canonical money', () => {
    const parsed = createItemInput.parse({ ...base, estimatedCost: '1500' })
    expect(parsed.estimatedCost).toBe('1500.00')
    expect(createItemInput.safeParse({ ...base, estimatedCost: '12.345' }).success).toBe(false)
  })
  it('a patch must change something', () => {
    expect(patchItemInput.safeParse({}).success).toBe(false)
    expect(patchItemInput.safeParse({ notes: '' }).success).toBe(true)
  })
})

describe('newItemDoc (AC-3, AC-12)', () => {
  const create = (over: object) =>
    newItemDoc(createItemInput.parse({ id: uuidv7(), title: 'Walk', ...over }), trip, OWNER, NOW, 'a5')
  it('builds startAt from the day and the India time, and takes the end key', () => {
    const doc = create({ startDay: '2026-12-21', startTime: '09:30' })
    expect(doc.startAt).toBe('2026-12-21T04:00:00.000Z')
    expect(doc.sortKey).toBe('a5')
    expect(doc.createdBy).toBe(OWNER)
  })
  it('keeps the sort key Undo sends back', () => {
    expect(create({ sortKey: 'Zz' }).sortKey).toBe('Zz')
  })
  it('refuses days outside the trip and an unknown category', () => {
    expect(errorFields(() => create({ startDay: '2026-12-26' }))).toHaveProperty('startDay')
    expect(errorFields(() => create({ startDay: '2026-12-24', endDay: '2026-12-27' }))).toHaveProperty('endDay')
    expect(errorFields(() => create({ categoryId: uuidv7() }))).toHaveProperty('categoryId')
  })
})

describe('applyItemPatch (AC-4)', () => {
  const timed = makeItem(trip, { startDay: '2026-12-21', startAt: istMoment('2026-12-21', '09:30'), sortKey: 'a0' })
  it('moving the day keeps the India clock time and asks for a new key', () => {
    const { doc, needsNewKey } = applyItemPatch(timed, { startDay: '2026-12-23' }, trip, OWNER, NOW)
    expect(doc.startAt).toBe(istMoment('2026-12-23', '09:30'))
    expect(needsNewKey).toBe(true)
  })
  it('Not scheduled clears the time and the last day', () => {
    const span = makeItem(trip, {
      startDay: '2026-12-21',
      endDay: '2026-12-23',
      startAt: istMoment('2026-12-21', '06:00'),
    })
    const { doc } = applyItemPatch(span, { startDay: null }, trip, OWNER, NOW)
    expect([doc.startDay, doc.endDay, doc.startAt, doc.endAt]).toEqual([null, null, null, null])
  })
  it('a multi day item keeps its length when its first day moves', () => {
    const span = untimed({ startDay: '2026-12-20', endDay: '2026-12-22' })
    expect(applyItemPatch(span, { startDay: '2026-12-22' }, trip, OWNER, NOW).doc.endDay).toBe('2026-12-24')
  })
  it('refuses a span pushed past the trip, on the last day field', () => {
    const span = untimed({ startDay: '2026-12-20', endDay: '2026-12-23' })
    expect(errorFields(() => applyItemPatch(span, { startDay: '2026-12-23' }, trip, OWNER, NOW))).toHaveProperty(
      'endDay',
    )
  })
  it('clearing the time keeps the day; only changed fields go to $set', () => {
    const { doc, needsNewKey } = applyItemPatch(timed, { startTime: null, title: 'Breakfast' }, trip, OWNER, NOW)
    expect(doc.startAt).toBeNull()
    expect(needsNewKey).toBe(false)
    expect(Object.keys(changedDocFields(timed, doc)).sort()).toEqual(['startAt', 'title', 'updatedAt'])
  })
})

describe('moveKey (AC-6)', () => {
  const day = '2026-12-21'
  const a = untimed({ startDay: day, sortKey: 'a0' })
  const b = untimed({ startDay: day, sortKey: 'a1' })
  const c = untimed({ startDay: day, sortKey: 'a2' })
  it('lands between the new neighbours', () => {
    const key = moveKey(c, a, b, 'a2')
    expect(key > 'a0' && key < 'a1').toBe(true)
    expect(moveKey(c, null, a, 'a2') < 'a0').toBe(true)
  })
  it('falls back to the end of the day when a neighbour moved away or is out of order', () => {
    const elsewhere = { ...b, startDay: '2026-12-22' }
    expect(moveKey(c, a, elsewhere, 'a2')).toBe(sortKeyBetween('a2', null))
    expect(moveKey(a, c, b, 'a2')).toBe(sortKeyBetween('a2', null)) // c.sortKey > b.sortKey
    const timed = { ...b, startAt: istMoment(day, '10:00') }
    expect(moveKey(c, a, timed, 'a2')).toBe(sortKeyBetween('a2', null))
  })
  it('two people dropping into the same gap both get valid keys', () => {
    const k1 = moveKey(c, a, b, 'a2')
    const k2 = moveKey(untimed({ startDay: day, sortKey: 'a3' }), a, b, 'a3')
    for (const k of [k1, k2]) expect(k > 'a0' && k < 'a1').toBe(true)
  })
})

describe('layoutPlan (AC-1, AC-2)', () => {
  const at = (day: string, t: string) => istMoment(day, t)
  const items = [
    untimed({ title: 'Check in', startDay: '2026-12-20', sortKey: 'a1' }),
    untimed({ title: 'Pack snacks', startDay: '2026-12-20', sortKey: 'a0' }),
    untimed({ title: 'Lunch', startDay: '2026-12-20', startAt: at('2026-12-20', '13:00') }),
    untimed({ title: 'Land', startDay: '2026-12-20', startAt: at('2026-12-20', '09:40') }),
    untimed({ title: 'Trek', startDay: '2026-12-21', endDay: '2026-12-23' }),
    untimed({ title: 'Idea', startDay: null }),
  ].map(toItemView)
  const plan = layoutPlan(trip, items)

  it('has one entry per trip date, numbered from 1', () => {
    expect(plan.days.map((d) => d.day)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ])
    expect(plan.days[2]!.number).toBe(3)
  })
  it('orders timed by time, then untimed by order', () => {
    const d1 = plan.days[0]!
    expect(d1.timed.map((x) => x.title)).toEqual(['Land', 'Lunch'])
    expect(d1.untimed.map((x) => x.title)).toEqual(['Pack snacks', 'Check in'])
  })
  it('shows a multi day item on each later day as "Day n of m"', () => {
    expect(plan.days[1]!.untimed.map((x) => x.title)).toEqual(['Trek'])
    expect(plan.days[2]!.continuing.map((e) => [e.item.title, e.part])).toEqual([['Trek', { n: 2, of: 3 }]])
    expect(plan.days[3]!.continuing[0]!.part).toEqual({ n: 3, of: 3 })
    expect(plan.days[4]!.continuing).toEqual([])
  })
  it('keeps Not scheduled apart', () => {
    expect(plan.notScheduled.map((x) => x.title)).toEqual(['Idea'])
  })
})

describe('the item form (AC-3, AC-4, AC-5)', () => {
  const item = toItemView(makeItem(trip, { startAt: istMoment('2026-12-21', '07:00') }))
  it('round trips an item through the form without changes', () => {
    const v = formFromItem(item)
    expect(v.startTime).toBe('07:00')
    expect(changedItemFields(v, v)).toEqual({})
  })
  it('sends only what changed, and "1500" for a stored "1500.00" is no change', () => {
    const v = formFromItem(item)
    expect(changedItemFields(v, { ...v, cost: '1500' })).toEqual({})
    expect(changedItemFields(v, { ...v, title: 'Tea walk', startTime: '' })).toEqual({
      title: 'Tea walk',
      startTime: null,
    })
  })
  it('a place with only an address asks for its name', () => {
    expect(checkItemForm({ ...emptyForm('2026-12-21'), title: 'Dinner', placeAddress: 'MG Road' })).toHaveProperty([
      'place.name',
    ])
    expect(checkItemForm({ ...emptyForm(null), title: 'Dinner' })).toEqual({})
  })
  it('several days without a last day asks for one', () => {
    expect(checkItemForm({ ...emptyForm('2026-12-21'), title: 'Trek', multiDay: true })).toHaveProperty('endDay')
  })
  it('clears the time and last day when the day is Not scheduled', () => {
    const f = fieldsFromForm({ ...emptyForm(''), title: 'X', startTime: '10:00', multiDay: true, endDay: '2026-12-22' })
    expect([f.startDay, f.startTime, f.endDay]).toEqual([null, null, null])
  })
  it('Undo sends back the same id, fields and order key', () => {
    const r = restoreInput(item)
    expect(r.id).toBe(item.id)
    expect(r.sortKey).toBe(item.sortKey)
    expect(createItemInput.safeParse(r).success).toBe(true)
  })
})

describe('reorder helpers (AC-6)', () => {
  const [a, b, c] = ['a0', 'a1', 'a2'].map((k) => toItemView(untimed({ sortKey: k })))
  it('reads the neighbours of the moved item', () => {
    expect(neighboursAfterMove([c!, a!, b!], c!.id)).toEqual({ beforeId: null, afterId: a!.id })
    expect(neighboursAfterMove([a!, c!, b!], c!.id)).toEqual({ beforeId: a!.id, afterId: b!.id })
  })
  it('gives a key for the instant update, or null when the cache is out of order', () => {
    const k = optimisticKey([a!, c!, b!], c!.id)!
    expect(k > 'a0' && k < 'a1').toBe(true)
    expect(
      optimisticKey(
        [c!, b!, a!].map((x, i) => ({ ...x, sortKey: ['a5', 'a1', 'a0'][i]! })),
        b!.id,
      ),
    ).toBeNull()
  })
})

describe('formatCost (AC-10)', () => {
  it('shows the trip currency code', () => {
    expect(formatCost('1500.00', 'INR')).toBe('INR 1,500')
    expect(formatCost('12.50', 'USD')).toBe('USD 12.50')
  })
})

describe('moving an item to another day', () => {
  const dayItem = (over: Partial<ItemDoc> = {}) => toItemView(untimed({ startDay: '2026-12-21', ...over }))

  it('lists every trip day and Not scheduled, marking where it is now', () => {
    const targets = moveTargets(dayItem(), '2026-12-20', '2026-12-25')
    expect(targets.map((t) => t.day)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      null,
    ])
    expect(targets.filter((t) => t.current).map((t) => t.day)).toEqual(['2026-12-21'])
    expect(targets.every((t) => t.fits)).toBe(true)
    expect(targets[0]?.label).toMatch(/^Day 1 · /)
    expect(targets.at(-1)?.label).toBe('Not scheduled')
  })

  it('marks an idea with no day as being in Not scheduled', () => {
    const targets = moveTargets(dayItem({ startDay: null }), '2026-12-20', '2026-12-25')
    expect(targets.filter((t) => t.current).map((t) => t.day)).toEqual([null])
  })

  it('keeps a several day item inside the trip', () => {
    // Runs 21 to 23: two days past its first day, so it cannot start after the 23rd.
    const span = dayItem({ endDay: '2026-12-23' })
    const fits = Object.fromEntries(moveTargets(span, '2026-12-20', '2026-12-25').map((t) => [t.day, t.fits]))
    expect(fits['2026-12-23']).toBe(true)
    expect(fits['2026-12-24']).toBe(false)
    expect(fits['2026-12-25']).toBe(false)
    expect(fits.null).toBe(true)
  })

  it('moving only the day keeps the clock time and the length, and asks for a new place in the day', () => {
    const timed = untimed({
      startDay: '2026-12-21',
      endDay: '2026-12-22',
      startAt: istMoment('2026-12-21', '09:30'),
      endAt: istMoment('2026-12-22', '11:00'),
    })
    const { doc, needsNewKey } = applyItemPatch(
      timed,
      patchItemInput.parse({ startDay: '2026-12-23' }),
      trip,
      OWNER,
      NOW,
    )
    expect(needsNewKey).toBe(true)
    expect(doc.startDay).toBe('2026-12-23')
    expect(doc.endDay).toBe('2026-12-24')
    expect(istClockOf(doc.startAt!)).toBe('09:30')
    expect(istClockOf(doc.endAt!)).toBe('11:00')
  })

  it('moving to Not scheduled clears the time, and Undo puts the day and time back', () => {
    const view = toItemView(untimed({ startDay: '2026-12-21', startAt: istMoment('2026-12-21', '09:30') }))
    const { doc } = applyItemPatch(
      makeItem(trip, { startDay: '2026-12-21', startAt: istMoment('2026-12-21', '09:30') }),
      patchItemInput.parse({ startDay: null }),
      trip,
      OWNER,
      NOW,
    )
    expect(doc.startDay).toBeNull()
    expect(doc.startAt).toBeNull()
    expect(backToPlace(view)).toEqual({ startDay: '2026-12-21', endDay: null, startTime: '09:30', endTime: null })
    expect(patchItemInput.safeParse(backToPlace(view)).success).toBe(true)
  })
})
