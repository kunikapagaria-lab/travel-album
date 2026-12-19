import { QueryClient } from '@tanstack/react-query'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { toTripView } from '../server/domain/trip-view.js'
import { LIMITS } from '../shared/limits.js'
import { keysAtEnd } from '../shared/packing-rules.js'
import { toTodoView, type TodoView } from '../shared/schema/index.js'
import { ApiRequestError } from '../src/lib/api-error.js'
import { applyBulkTodos, applyCreateTodo, applyReopenTodos, applyUpdateTodo } from '../src/lib/optimistic.js'
import { EDITOR, makeTodo, makeTrip, OWNER } from './fixtures.js'

/** Spec 0014, AC-17: to do changes show at once on the phone, built by the same rules as the server. */

beforeAll(() => {
  const user = JSON.stringify({ id: OWNER, name: 'Asha', email: 'asha@example.com', image: null })
  vi.stubGlobal('localStorage', { getItem: () => user, setItem: () => undefined, removeItem: () => undefined })
})

const trip = makeTrip()
const profiles = new Map([
  [OWNER, { name: 'Asha', email: 'asha@example.com', image: null }],
  [EDITOR, { name: 'Ravi', email: null, image: null }],
])

function clientWith(items: TodoView[] = []) {
  const qc = new QueryClient()
  qc.setQueryData(['trip', trip._id], toTripView(trip, profiles, OWNER))
  qc.setQueryData(['todos', trip._id], items)
  return qc
}
const rows = (qc: QueryClient) => qc.getQueryData<TodoView[]>(['todos', trip._id]) ?? []

describe('to dos on the phone (spec 0014, AC-17)', () => {
  it('a new task shows at once, at the end of its list, owned by you on Mine', () => {
    const qc = clientWith()
    applyCreateTodo(qc, trip._id, { id: uuidv7(), list: 'shared', text: ' Book the cab ' })
    applyCreateTodo(qc, trip._id, { id: uuidv7(), list: 'shared', text: 'Web check in' })
    applyCreateTodo(qc, trip._id, { id: uuidv7(), list: 'mine', text: 'Renew passport' })
    const [a, b, c] = rows(qc)
    expect(a).toMatchObject({ text: 'Book the cab', list: 'shared', done: false })
    expect(b!.sortKey > a!.sortKey).toBe(true)
    expect(c).toMatchObject({ list: 'mine', createdBy: OWNER })
  })

  it('sending the same id twice leaves one task', () => {
    const qc = clientWith()
    const id = uuidv7()
    applyCreateTodo(qc, trip._id, { id, list: 'shared', text: 'Book the cab' })
    applyCreateTodo(qc, trip._id, { id, list: 'shared', text: 'Book the cab' })
    expect(rows(qc)).toHaveLength(1)
  })

  it('refuses what the server would: empty text, a stranger as assignee, a full list', () => {
    const qc = clientWith()
    expect(() => applyCreateTodo(qc, trip._id, { id: uuidv7(), list: 'shared', text: '   ' })).toThrow(ApiRequestError)
    expect(() =>
      applyCreateTodo(qc, trip._id, { id: uuidv7(), list: 'shared', text: 'x', assigneeId: 'stranger' }),
    ).toThrow(ApiRequestError)
    const full = keysAtEnd(null, LIMITS.todos).map((sortKey) => toTodoView(makeTodo(trip, { sortKey })))
    const crowded = clientWith(full)
    expect(() => applyCreateTodo(crowded, trip._id, { id: uuidv7(), list: 'shared', text: 'one more' })).toThrow(
      /already has 300 tasks/,
    )
    expect(rows(crowded)).toHaveLength(LIMITS.todos)
  })

  it('a paste adds the lines in order, or nothing when it does not fit', () => {
    const qc = clientWith()
    applyBulkTodos(qc, trip._id, {
      list: 'mine',
      items: ['Insurance', 'Visa', 'Cab'].map((text) => ({ id: uuidv7(), text })),
    })
    const added = rows(qc)
    expect(added.map((x) => x.text)).toEqual(['Insurance', 'Visa', 'Cab'])
    expect(added.every((x) => x.list === 'mine')).toBe(true)
    expect([...added.map((x) => x.sortKey)].sort()).toEqual(added.map((x) => x.sortKey))

    const nearlyFull = clientWith(
      keysAtEnd(null, LIMITS.todos - 1).map((sortKey) => toTodoView(makeTodo(trip, { sortKey }))),
    )
    const two = [
      { id: uuidv7(), text: 'a' },
      { id: uuidv7(), text: 'b' },
    ]
    expect(() => applyBulkTodos(nearlyFull, trip._id, { list: 'shared', items: two })).toThrow(
      /1 more task to this list; your paste has 2/,
    )
    expect(rows(nearlyFull)).toHaveLength(LIMITS.todos - 1)
  })

  it('ticking sets who ticked, unticking clears it, and only the sent fields change', () => {
    const doc = makeTodo(trip, { assigneeId: EDITOR })
    const qc = clientWith([toTodoView(doc)])
    applyUpdateTodo(qc, trip._id, doc._id, { done: true })
    expect(rows(qc)[0]).toMatchObject({ done: true, doneBy: OWNER, assigneeId: EDITOR, text: 'Book the cab' })
    applyUpdateTodo(qc, trip._id, doc._id, { done: false, text: 'Book the big cab' })
    expect(rows(qc)[0]).toMatchObject({ done: false, doneBy: null, text: 'Book the big cab' })
  })

  it('an edit to a task that is gone changes nothing', () => {
    const qc = clientWith()
    applyUpdateTodo(qc, trip._id, uuidv7(), { done: true })
    expect(rows(qc)).toEqual([])
  })

  it('Reopen all done clears only the chosen list', () => {
    const qc = clientWith([
      toTodoView(makeTodo(trip, { text: 'shared', done: true, doneBy: EDITOR })),
      toTodoView(makeTodo(trip, { text: 'mine', ownerId: OWNER, done: true, doneBy: OWNER })),
    ])
    applyReopenTodos(qc, trip._id, 'mine')
    const [shared, mine] = rows(qc)
    expect(shared!.done).toBe(true)
    expect(mine).toMatchObject({ done: false, doneBy: null })
  })
})
