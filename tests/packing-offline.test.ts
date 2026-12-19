import { QueryClient } from '@tanstack/react-query'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { toTripView } from '../server/domain/trip-view.js'
import { LIMITS } from '../shared/limits.js'
import { keysAtEnd } from '../shared/packing-rules.js'
import { toPackingView, type PackingItemView } from '../shared/schema/index.js'
import { ApiRequestError } from '../src/lib/api-error.js'
import { applyBulkPacking, applyCreatePacking, applyUntickPacking, applyUpdatePacking } from '../src/lib/optimistic.js'
import { EDITOR, makePacking, makeTrip, OWNER } from './fixtures.js'

/** Spec 0013, AC-17: packing changes show at once on the phone, built by the same rules as the server. */

beforeAll(() => {
  const user = JSON.stringify({ id: OWNER, name: 'Asha', email: 'asha@example.com', image: null })
  vi.stubGlobal('localStorage', { getItem: () => user, setItem: () => undefined, removeItem: () => undefined })
})

const trip = makeTrip()
const profiles = new Map([
  [OWNER, { name: 'Asha', email: 'asha@example.com', image: null }],
  [EDITOR, { name: 'Ravi', email: null, image: null }],
])

function clientWith(items: PackingItemView[] = []) {
  const qc = new QueryClient()
  qc.setQueryData(['trip', trip._id], toTripView(trip, profiles, OWNER))
  qc.setQueryData(['packing', trip._id], items)
  return qc
}
const rows = (qc: QueryClient) => qc.getQueryData<PackingItemView[]>(['packing', trip._id]) ?? []

describe('packing on the phone (spec 0013, AC-17)', () => {
  it('a new item shows at once, at the end of its list, owned by you on Mine', () => {
    const qc = clientWith()
    applyCreatePacking(qc, trip._id, { id: uuidv7(), list: 'shared', text: ' Speaker ', section: 'Gadgets' })
    applyCreatePacking(qc, trip._id, { id: uuidv7(), list: 'shared', text: 'Power strip', section: 'gadgets' })
    applyCreatePacking(qc, trip._id, { id: uuidv7(), list: 'mine', text: 'Charger' })
    const [a, b, c] = rows(qc)
    expect(a).toMatchObject({ text: 'Speaker', section: 'Gadgets', list: 'shared', packed: false })
    expect(b!.section).toBe('Gadgets')
    expect(b!.sortKey > a!.sortKey).toBe(true)
    expect(c).toMatchObject({ list: 'mine', createdBy: OWNER })
  })

  it('sending the same id twice leaves one item', () => {
    const qc = clientWith()
    const id = uuidv7()
    applyCreatePacking(qc, trip._id, { id, list: 'shared', text: 'Speaker' })
    applyCreatePacking(qc, trip._id, { id, list: 'shared', text: 'Speaker' })
    expect(rows(qc)).toHaveLength(1)
  })

  it('refuses what the server would: empty text, a stranger as assignee, a full list', () => {
    const qc = clientWith()
    expect(() => applyCreatePacking(qc, trip._id, { id: uuidv7(), list: 'shared', text: '   ' })).toThrow(
      ApiRequestError,
    )
    expect(() =>
      applyCreatePacking(qc, trip._id, { id: uuidv7(), list: 'shared', text: 'x', assigneeId: 'stranger' }),
    ).toThrow(ApiRequestError)
    const full = keysAtEnd(null, LIMITS.packingItems).map((sortKey) => toPackingView(makePacking(trip, { sortKey })))
    const crowded = clientWith(full)
    expect(() => applyCreatePacking(crowded, trip._id, { id: uuidv7(), list: 'shared', text: 'one more' })).toThrow(
      /already has 300 items/,
    )
    expect(rows(crowded)).toHaveLength(LIMITS.packingItems)
  })

  it('a paste adds the lines in order into one section, or nothing when it does not fit', () => {
    const qc = clientWith()
    applyBulkPacking(qc, trip._id, {
      list: 'mine',
      section: 'Documents',
      items: ['Passport', 'Visa', 'Tickets'].map((text) => ({ id: uuidv7(), text })),
    })
    const added = rows(qc)
    expect(added.map((x) => x.text)).toEqual(['Passport', 'Visa', 'Tickets'])
    expect(added.every((x) => x.section === 'Documents' && x.list === 'mine')).toBe(true)
    expect([...added.map((x) => x.sortKey)].sort()).toEqual(added.map((x) => x.sortKey))

    const nearlyFull = clientWith(
      keysAtEnd(null, LIMITS.packingItems - 1).map((sortKey) => toPackingView(makePacking(trip, { sortKey }))),
    )
    const two = [
      { id: uuidv7(), text: 'a' },
      { id: uuidv7(), text: 'b' },
    ]
    expect(() => applyBulkPacking(nearlyFull, trip._id, { list: 'shared', items: two })).toThrow(
      /1 more item to this list; your paste has 2/,
    )
    expect(rows(nearlyFull)).toHaveLength(LIMITS.packingItems - 1)
  })

  it('ticking sets who ticked, unticking clears it, and only the sent fields change', () => {
    const doc = makePacking(trip, { section: 'Gadgets' })
    const qc = clientWith([toPackingView(doc)])
    applyUpdatePacking(qc, trip._id, doc._id, { packed: true })
    expect(rows(qc)[0]).toMatchObject({ packed: true, packedBy: OWNER, section: 'Gadgets', text: 'Speaker' })
    applyUpdatePacking(qc, trip._id, doc._id, { packed: false, text: 'Big speaker' })
    expect(rows(qc)[0]).toMatchObject({ packed: false, packedBy: null, text: 'Big speaker' })
  })

  it('an edit to an item that is gone changes nothing', () => {
    const qc = clientWith()
    applyUpdatePacking(qc, trip._id, uuidv7(), { packed: true })
    expect(rows(qc)).toEqual([])
  })

  it('Untick all clears only the chosen list', () => {
    const qc = clientWith([
      toPackingView(makePacking(trip, { text: 'shared', packed: true, packedBy: EDITOR })),
      toPackingView(makePacking(trip, { text: 'mine', ownerId: OWNER, packed: true, packedBy: OWNER })),
    ])
    applyUntickPacking(qc, trip._id, 'mine')
    const [shared, mine] = rows(qc)
    expect(shared!.packed).toBe(true)
    expect(mine).toMatchObject({ packed: false, packedBy: null })
  })
})
