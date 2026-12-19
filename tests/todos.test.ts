import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { applyTodoPatch, newTodoDoc } from '../server/domain/todos.js'
import { COLLECTIONS, toTodoView, type TodoView } from '../shared/schema/index.js'
import { bulkTodoInput, createTodoInput, patchTodoInput } from '../shared/schema/todos-api.js'
import { groupTodos, doneLine, parseTodoPaste } from '../src/lib/todo-rules.js'
import { EDITOR, makeTodo, makeTrip, OWNER } from './fixtures.js'

const trip = makeTrip()
const MEMBERS = [OWNER, EDITOR]
const NOW = '2026-12-02T06:00:00.000Z'

const view = (over: Partial<TodoView> = {}): TodoView => ({ ...toTodoView(makeTodo(trip)), ...over })

describe('groupTodos (spec 0014, AC-1, AC-2, AC-3, AC-5)', () => {
  const items: TodoView[] = [
    view({ id: '1', text: 'Book the cab', sortKey: 'a1' }),
    view({ id: '2', text: 'Web check in', sortKey: 'a2', assigneeId: EDITOR }),
    view({ id: '3', text: 'Insurance', sortKey: 'a3', done: true, doneBy: OWNER }),
    view({ id: '4', text: 'Exchange money', sortKey: 'a0' }),
    view({ id: '5', text: 'Mine only', list: 'mine', sortKey: 'a5' }),
  ]
  it('one flat open list in key order, done tasks apart, and the lists kept apart', () => {
    const g = groupTodos(items, 'shared')
    expect(g.open.map((x) => x.text)).toEqual(['Exchange money', 'Book the cab', 'Web check in'])
    expect(g.done.map((x) => x.text)).toEqual(['Insurance'])
    expect(g.total).toBe(4)
    expect(g.doneCount).toBe(1)
    expect(groupTodos(items, 'mine').total).toBe(1)
  })
  it('the assigned filter narrows both lists but not the count line', () => {
    const g = groupTodos(items, 'shared', EDITOR)
    expect(g.open.map((x) => x.text)).toEqual(['Web check in'])
    expect(g.done).toEqual([])
    expect(g.total).toBe(4)
    expect(g.doneCount).toBe(1)
  })
  it('the count line reads "X of Y done"', () => {
    expect(doneLine(3, 12)).toBe('3 of 12 done')
  })
})

describe('parseTodoPaste (AC-8)', () => {
  it('splits lines, strips bullets and checkboxes, drops blanks', () => {
    const r = parseTodoPaste('- Buy insurance\n* Web check in\n[ ] Exchange money\n\n  Book cab  ', 300)
    expect(r.lines).toEqual(['Buy insurance', 'Web check in', 'Exchange money', 'Book cab'])
    expect(r.problem).toBeNull()
  })
  it('refuses a long line, too many lines, or more than the room, in task wording', () => {
    expect(parseTodoPaste('x'.repeat(201), 10).problem).toMatch(/over 200 characters/)
    expect(parseTodoPaste(Array.from({ length: 101 }, (_, i) => `a${i}`).join('\n'), 500).problem).toMatch(
      /at most 100 tasks/,
    )
    expect(parseTodoPaste('a\nb\nc', 2).problem).toBe('You can add 2 more tasks to this list; your paste has 3')
    expect(parseTodoPaste('a\nb', 1).problem).toBe('You can add 1 more task to this list; your paste has 2')
  })
  it('an empty paste is not a problem, just nothing to add', () => {
    const r = parseTodoPaste('  \n \n', 10)
    expect(r.lines).toEqual([])
    expect(r.problem).toBeNull()
  })
})

describe('request schemas (AC-7, AC-8)', () => {
  const id = uuidv7()
  it('trims text and defaults the assignee and done', () => {
    expect(createTodoInput.parse({ id, list: 'shared', text: '  Book cab ' })).toMatchObject({
      text: 'Book cab',
      assigneeId: null,
      done: false,
    })
  })
  it('refuses empty or too long text and a list that is not shared or mine', () => {
    expect(createTodoInput.safeParse({ id, list: 'shared', text: '   ' }).success).toBe(false)
    expect(createTodoInput.safeParse({ id, list: 'shared', text: 'x'.repeat(201) }).success).toBe(false)
    expect(createTodoInput.safeParse({ id, list: 'group', text: 'x' }).success).toBe(false)
  })
  it('the bulk body holds 1 to 100 tasks', () => {
    expect(bulkTodoInput.safeParse({ list: 'mine', items: [] }).success).toBe(false)
    const many = Array.from({ length: 101 }, () => ({ id: uuidv7(), text: 'x' }))
    expect(bulkTodoInput.safeParse({ list: 'mine', items: many }).success).toBe(false)
    expect(bulkTodoInput.safeParse({ list: 'mine', items: many.slice(0, 100) }).success).toBe(true)
  })
  it('a patch needs something to change', () => {
    expect(patchTodoInput.safeParse({}).success).toBe(false)
    expect(patchTodoInput.parse({ assigneeId: null }).assigneeId).toBeNull()
  })
})

describe('newTodoDoc and applyTodoPatch (AC-3, AC-10, AC-19)', () => {
  const create = (over: Record<string, unknown> = {}) => ({
    id: uuidv7(),
    list: 'shared' as const,
    text: 'Book cab',
    assigneeId: null,
    ...over,
  })

  it('the server sets the owner: null for shared, the person for mine', () => {
    expect(newTodoDoc(create(), trip._id, OWNER, MEMBERS, 'a0', NOW).ownerId).toBeNull()
    expect(newTodoDoc(create({ list: 'mine' }), trip._id, OWNER, MEMBERS, 'a0', NOW).ownerId).toBe(OWNER)
  })
  it('a task made done says who did it (Undo)', () => {
    expect(newTodoDoc(create({ done: true }), trip._id, OWNER, MEMBERS, 'a0', NOW)).toMatchObject({
      done: true,
      doneBy: OWNER,
    })
  })
  it('assigning needs a current member and the shared list', () => {
    expect(() => newTodoDoc(create({ assigneeId: 'stranger' }), trip._id, OWNER, MEMBERS, 'a0', NOW)).toThrow(
      /not on this trip/,
    )
    expect(() => newTodoDoc(create({ list: 'mine', assigneeId: EDITOR }), trip._id, OWNER, MEMBERS, 'a0', NOW)).toThrow(
      /shared list/,
    )
    expect(newTodoDoc(create({ assigneeId: EDITOR }), trip._id, OWNER, MEMBERS, 'a0', NOW).assigneeId).toBe(EDITOR)
  })
  it('ticking records who ticked; unticking clears it; the later person wins', () => {
    const base = makeTodo(trip)
    const byOwner = applyTodoPatch(base, { done: true }, OWNER, MEMBERS, NOW)
    expect(byOwner).toMatchObject({ done: true, doneBy: OWNER })
    const byEditor = applyTodoPatch(byOwner, { done: true }, EDITOR, MEMBERS, NOW)
    expect(byEditor).toMatchObject({ done: true, doneBy: EDITOR })
    expect(applyTodoPatch(byEditor, { done: false }, OWNER, MEMBERS, NOW)).toMatchObject({ done: false, doneBy: null })
  })
  it('changes only the fields sent', () => {
    const base = makeTodo(trip, { assigneeId: OWNER })
    const next = applyTodoPatch(base, { text: 'Book the big cab' }, EDITOR, MEMBERS, NOW)
    expect(next).toMatchObject({ text: 'Book the big cab', assigneeId: OWNER, updatedBy: EDITOR })
  })
  it('a personal task takes no assignee', () => {
    expect(() =>
      applyTodoPatch(makeTodo(trip, { ownerId: OWNER }), { assigneeId: EDITOR }, OWNER, MEMBERS, NOW),
    ).toThrow(/shared list/)
  })
})

describe('registration (spec 0014)', () => {
  it('todos is trip scoped and personal, so trip delete and tripScope cover it', () => {
    expect(COLLECTIONS.todos).toMatchObject({ tripScoped: true, personal: true })
  })
  it('no to do field is ever public', () => {
    expect(Object.values(COLLECTIONS.todos.privacy)).not.toContain('public')
  })
  it('a view shows the list, not the owner, and names a former member who ticked', () => {
    const v = toTodoView(makeTodo(trip, { ownerId: OWNER, done: true, doneBy: 'gone' }), new Map([['gone', 'Meera']]))
    expect(v.list).toBe('mine')
    expect(Object.keys(v)).not.toContain('ownerId')
    expect(Object.keys(v)).not.toContain('tripId')
    expect(v.doneByName).toBe('Meera')
  })
})
