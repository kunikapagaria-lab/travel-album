import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { applyPackingPatch, newPackingDoc } from '../server/domain/packing.js'
import { keysAtEnd, matchSection } from '../shared/packing-rules.js'
import { COLLECTIONS, toPackingView, type PackingItemView } from '../shared/schema/index.js'
import { bulkPackingInput, createPackingInput, patchPackingInput } from '../shared/schema/packing-api.js'
import { groupPacking, parsePaste, sectionsOn } from '../src/lib/packing-rules.js'
import { EDITOR, makePacking, makeTrip, OWNER } from './fixtures.js'

const trip = makeTrip()
const MEMBERS = [OWNER, EDITOR]
const NOW = '2026-12-02T06:00:00.000Z'

const view = (over: Partial<PackingItemView> = {}): PackingItemView => ({
  ...toPackingView(makePacking(trip)),
  ...over,
})

describe('matchSection (spec 0013, AC-6)', () => {
  it('reuses the spelling of an existing section, ignoring case and spaces', () => {
    expect(matchSection(' clothes ', ['Clothes', null])).toBe('Clothes')
    expect(matchSection('Dry   Bags', ['dry bags'])).toBe('dry bags')
  })
  it('keeps a new name as typed, trimmed; empty is no section', () => {
    expect(matchSection('  Gadgets ', ['Clothes'])).toBe('Gadgets')
    expect(matchSection('   ', ['Clothes'])).toBeNull()
    expect(matchSection(null, [])).toBeNull()
  })
})

describe('keysAtEnd', () => {
  it('gives keys that sort in the order made, after the last key', () => {
    const keys = keysAtEnd('a5', 4)
    expect([...keys].sort()).toEqual(keys)
    expect(keys[0]! > 'a5').toBe(true)
  })
})

describe('groupPacking (AC-2, AC-3, AC-5)', () => {
  const items: PackingItemView[] = [
    view({ id: '1', text: 'Passport', section: 'Documents', sortKey: 'a1' }),
    view({ id: '2', text: 'Towel', section: null, sortKey: 'a2' }),
    view({ id: '3', text: 'Shirt', section: 'Clothes', sortKey: 'a3' }),
    view({ id: '4', text: 'Visa', section: 'Documents', sortKey: 'a4', packed: true, packedBy: OWNER }),
    view({ id: '5', text: 'Speaker', section: 'Gadgets', sortKey: 'a5', assigneeId: EDITOR }),
    view({ id: '6', text: 'Mine only', list: 'mine', sortKey: 'a6' }),
  ]
  it('orders sections by their first item, with no section last, and keeps lists apart', () => {
    const g = groupPacking(items, 'shared')
    expect(g.sections.map((s) => s.name)).toEqual(['Documents', 'Clothes', 'Gadgets', null])
    expect(g.sections[0]!.items.map((x) => x.text)).toEqual(['Passport'])
    expect(g.packed.map((x) => x.text)).toEqual(['Visa'])
    expect(g.total).toBe(5)
    expect(g.packedCount).toBe(1)
    expect(groupPacking(items, 'mine').total).toBe(1)
  })
  it('the filter narrows items but not the count line', () => {
    const g = groupPacking(items, 'shared', EDITOR)
    expect(g.sections.flatMap((s) => s.items).map((x) => x.text)).toEqual(['Speaker'])
    expect(g.packed).toEqual([])
    expect(g.total).toBe(5)
    expect(g.packedCount).toBe(1)
  })
  it('lists sections in order of first appearance, packed items included', () => {
    expect(sectionsOn(items, 'shared')).toEqual(['Documents', 'Clothes', 'Gadgets'])
  })
})

describe('parsePaste (AC-8)', () => {
  it('splits lines, strips bullets and checkboxes, drops blanks', () => {
    const r = parsePaste('- Passport\n* Charger\n• Socks\n[ ] Sunscreen\n[x] Hat\n\n  Towel  \r\n- [ ] Flip flops', 300)
    expect(r.lines).toEqual(['Passport', 'Charger', 'Socks', 'Sunscreen', 'Hat', 'Towel', 'Flip flops'])
    expect(r.problem).toBeNull()
  })
  it('keeps a leading dash that is part of the text', () => {
    expect(parsePaste('-5 degree jacket', 10).lines).toEqual(['-5 degree jacket'])
  })
  it('refuses a long line, too many lines, or more than the room', () => {
    expect(parsePaste('x'.repeat(201), 10).problem).toMatch(/over 200 characters/)
    expect(parsePaste(Array.from({ length: 101 }, (_, i) => `a${i}`).join('\n'), 500).problem).toMatch(/at most 100/)
    expect(parsePaste('a\nb\nc', 2).problem).toBe('You can add 2 more items to this list; your paste has 3')
    expect(parsePaste('a\nb', 1).problem).toBe('You can add 1 more item to this list; your paste has 2')
  })
  it('an empty paste is not a problem, just nothing to add', () => {
    const r = parsePaste('  \n \n', 10)
    expect(r.lines).toEqual([])
    expect(r.problem).toBeNull()
  })
})

describe('request schemas (AC-7, AC-8, AC-10)', () => {
  const id = uuidv7()
  it('trims text, defaults section, assignee and packed', () => {
    const r = createPackingInput.parse({ id, list: 'shared', text: '  Speaker ' })
    expect(r).toMatchObject({ text: 'Speaker', section: null, assigneeId: null, packed: false })
  })
  it('refuses empty, too long text and a list that is not shared or mine', () => {
    expect(createPackingInput.safeParse({ id, list: 'shared', text: '   ' }).success).toBe(false)
    expect(createPackingInput.safeParse({ id, list: 'shared', text: 'x'.repeat(201) }).success).toBe(false)
    expect(createPackingInput.safeParse({ id, list: 'group', text: 'x' }).success).toBe(false)
  })
  it('the bulk body holds 1 to 100 items', () => {
    expect(bulkPackingInput.safeParse({ list: 'mine', items: [] }).success).toBe(false)
    const many = Array.from({ length: 101 }, () => ({ id: uuidv7(), text: 'x' }))
    expect(bulkPackingInput.safeParse({ list: 'mine', items: many }).success).toBe(false)
    expect(bulkPackingInput.safeParse({ list: 'mine', items: many.slice(0, 100) }).success).toBe(true)
  })
  it('a patch needs something to change; null clears a section', () => {
    expect(patchPackingInput.safeParse({}).success).toBe(false)
    expect(patchPackingInput.parse({ section: null }).section).toBeNull()
  })
})

describe('newPackingDoc and applyPackingPatch (AC-3, AC-10, AC-19)', () => {
  const create = (over: Record<string, unknown> = {}) => ({
    id: uuidv7(),
    list: 'shared' as const,
    text: 'Speaker',
    section: null,
    assigneeId: null,
    ...over,
  })

  it('the server sets the owner: null for shared, the person for mine', () => {
    expect(newPackingDoc(create(), trip._id, OWNER, MEMBERS, [], 'a0', NOW).ownerId).toBeNull()
    expect(newPackingDoc(create({ list: 'mine' }), trip._id, OWNER, MEMBERS, [], 'a0', NOW).ownerId).toBe(OWNER)
  })
  it('an item made with packed true says who packed it (Undo)', () => {
    const d = newPackingDoc(create({ packed: true }), trip._id, OWNER, MEMBERS, [], 'a0', NOW)
    expect(d).toMatchObject({ packed: true, packedBy: OWNER })
  })
  it('assigning needs a current member and the shared list', () => {
    expect(() => newPackingDoc(create({ assigneeId: 'stranger' }), trip._id, OWNER, MEMBERS, [], 'a0', NOW)).toThrow(
      /not on this trip/,
    )
    expect(() =>
      newPackingDoc(create({ list: 'mine', assigneeId: EDITOR }), trip._id, OWNER, MEMBERS, [], 'a0', NOW),
    ).toThrow(/shared list/)
    expect(newPackingDoc(create({ assigneeId: EDITOR }), trip._id, OWNER, MEMBERS, [], 'a0', NOW).assigneeId).toBe(
      EDITOR,
    )
  })
  it('ticking records who ticked; unticking clears it; the later person wins', () => {
    const base = makePacking(trip)
    const byOwner = applyPackingPatch(base, { packed: true }, OWNER, MEMBERS, [], NOW)
    expect(byOwner).toMatchObject({ packed: true, packedBy: OWNER })
    const byEditor = applyPackingPatch(byOwner, { packed: true }, EDITOR, MEMBERS, [], NOW)
    expect(byEditor).toMatchObject({ packed: true, packedBy: EDITOR })
    expect(applyPackingPatch(byEditor, { packed: false }, OWNER, MEMBERS, [], NOW)).toMatchObject({
      packed: false,
      packedBy: null,
    })
  })
  it('changes only the fields sent', () => {
    const base = makePacking(trip, { section: 'Gadgets', assigneeId: OWNER })
    const next = applyPackingPatch(base, { text: 'Big speaker' }, EDITOR, MEMBERS, [], NOW)
    expect(next).toMatchObject({ text: 'Big speaker', section: 'Gadgets', assigneeId: OWNER, updatedBy: EDITOR })
  })
  it('a new section reuses an existing spelling', () => {
    const next = applyPackingPatch(makePacking(trip), { section: 'gadgets' }, OWNER, MEMBERS, ['Gadgets'], NOW)
    expect(next.section).toBe('Gadgets')
  })
  it('a personal item takes no assignee', () => {
    expect(() =>
      applyPackingPatch(makePacking(trip, { ownerId: OWNER }), { assigneeId: EDITOR }, OWNER, MEMBERS, [], NOW),
    ).toThrow(/shared list/)
  })
})

describe('registration (spec 0013)', () => {
  it('packingItems is trip scoped and personal, so trip delete and tripScope cover it', () => {
    expect(COLLECTIONS.packingItems).toMatchObject({ tripScoped: true, personal: true })
  })
  it('no packing field is ever public', () => {
    expect(Object.values(COLLECTIONS.packingItems.privacy)).not.toContain('public')
  })
  it('a view shows the list, not the owner, and names a former member who ticked', () => {
    const doc = makePacking(trip, { ownerId: OWNER, packed: true, packedBy: 'gone' })
    const v = toPackingView(doc, new Map([['gone', 'Meera']]))
    expect(v.list).toBe('mine')
    expect(Object.keys(v)).not.toContain('ownerId')
    expect(Object.keys(v)).not.toContain('tripId')
    expect(v.packedByName).toBe('Meera')
  })
})
