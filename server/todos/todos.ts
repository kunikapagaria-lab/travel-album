import { MongoServerError } from 'mongodb'
import type { z } from 'zod'
import { LIMITS } from '../../shared/limits.js'
import { keyAtEnd, keysAtEnd, lastKeyOf } from '../../shared/packing-rules.js'
import {
  toTodoView,
  type bulkTodoInput,
  type createTodoInput,
  type patchTodoInput,
  type TodoDoc,
  type TodoList,
  type TodoView,
} from '../../shared/schema/index.js'
import { todos } from '../collections.js'
import { applyTodoPatch, newTodoDoc } from '../domain/todos.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bumpRev } from '../trips/rev.js'

/**
 * The to do lists (spec 0014). Every function checks membership first and
 * reaches tasks only through tripScope, so a personal task of another person,
 * or an id from another trip, is never found (AC-14). The shared list is open
 * to every member; a personal task only to its owner.
 */

const nowIso = () => new Date().toISOString()
const gone = () => new ApiError('not_found', 'Someone deleted this task')
const taken = () => new ApiError('conflict', 'That task ID is already taken')

/** The owner filter for a list: null is the shared list, the person's id is their own. */
const ownerOf = (list: TodoList, userId: string) => (list === 'shared' ? null : userId)

const byKey = (a: TodoDoc, b: TodoDoc) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)

const limitMessage = (list: TodoList) =>
  (list === 'shared' ? 'The shared list' : 'Your list') + ` already has ${LIMITS.todos} tasks`

type Scope = ReturnType<typeof tripScope>

/** Everything on one list, in key order. */
async function listOf(scope: Scope, list: TodoList, userId: string): Promise<TodoDoc[]> {
  const docs = await scope.find('todos', { ownerId: ownerOf(list, userId) }).toArray()
  return docs.sort(byKey)
}

/** The shared tasks plus your own (at most 300 of each), so no paging. */
export async function listTodos(tripId: string, userId: string): Promise<TodoView[]> {
  const trip = await requireTripMember(userId, tripId)
  const docs = await tripScope(userId, trip).find('todos').toArray()
  const former = new Map(trip.formerMembers.map((f) => [f.userId, f.name]))
  return docs.sort(byKey).map((d) => toTodoView(d, former))
}

/** A task that already exists under this id: the same one again (a retry or Undo), or a conflict. */
function replay(existing: TodoDoc, tripId: string, userId: string, list: TodoList): TodoView {
  const sameList = existing.ownerId === ownerOf(list, userId)
  if (existing.tripId !== tripId || !sameList) throw taken()
  return toTodoView(existing)
}

/** Creates a task, safe to repeat: the same id again returns it unchanged (also how Undo works). */
export async function createTodo(
  tripId: string,
  userId: string,
  input: z.output<typeof createTodoInput>,
): Promise<{ item: TodoView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const existing = await todos.findOne({ _id: input.id })
  if (existing) return { item: replay(existing, trip._id, userId, input.list), created: false }

  const onList = await listOf(scope, input.list, userId)
  if (onList.length >= LIMITS.todos) throw new ApiError('conflict', limitMessage(input.list))
  const doc = newTodoDoc(
    input,
    trip._id,
    userId,
    trip.members.map((m) => m.userId),
    keyAtEnd(lastKeyOf(onList)),
    nowIso(),
  )
  try {
    await scope.insertOne('todos', doc)
    await bumpRev(trip._id)
    return { item: toTodoView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await todos.findOne({ _id: input.id })
      if (again) return { item: replay(again, trip._id, userId, input.list), created: false }
    }
    throw e
  }
}

/**
 * Adds a pasted list in one go (AC-8): all or nothing against the limit. An id
 * that already exists in this list is returned as it is, so a retry adds nothing twice.
 */
export async function createTodoBulk(
  tripId: string,
  userId: string,
  input: z.output<typeof bulkTodoInput>,
): Promise<TodoView[]> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const ids = input.items.map((i) => i.id)
  if (new Set(ids).size !== ids.length) throw new ApiError('validation_error', 'The same task appears twice')

  const found = await todos.find({ _id: { $in: ids } }).toArray()
  const foundById = new Map(found.map((d) => [d._id, d]))
  const already = input.items.flatMap((i) => {
    const d = foundById.get(i.id)
    return d ? [replay(d, trip._id, userId, input.list)] : []
  })
  const fresh = input.items.filter((i) => !foundById.has(i.id))

  const onList = await listOf(scope, input.list, userId)
  const room = Math.max(0, LIMITS.todos - onList.length)
  if (fresh.length > room) {
    throw new ApiError(
      'conflict',
      `You can add ${room} more ${room === 1 ? 'task' : 'tasks'} to this list; your paste has ${fresh.length}`,
    )
  }
  if (fresh.length === 0) return already

  const memberIds = trip.members.map((m) => m.userId)
  const keys = keysAtEnd(lastKeyOf(onList), fresh.length)
  const now = nowIso()
  const docs = fresh.map((i, n) =>
    newTodoDoc(
      { id: i.id, list: input.list, text: i.text, assigneeId: null },
      trip._id,
      userId,
      memberIds,
      keys[n]!,
      now,
    ),
  )
  // Built here from the session (tripId, owner), never from the request, so no scope check is skipped.
  await todos.insertMany(docs)
  await bumpRev(trip._id)
  return [...already, ...docs.map((d) => toTodoView(d))].sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
}

/** Changes only the fields sent (AC-19). 404 when it was deleted meanwhile, or is not yours. */
export async function patchTodo(
  tripId: string,
  todoId: string,
  userId: string,
  patch: z.output<typeof patchTodoInput>,
): Promise<TodoView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('todos', { _id: todoId })
  if (!old) throw gone()
  const doc = applyTodoPatch(
    old,
    patch,
    userId,
    trip.members.map((m) => m.userId),
    nowIso(),
  )

  const set: Partial<TodoDoc> = { updatedAt: doc.updatedAt, updatedBy: userId }
  if (patch.text !== undefined) set.text = doc.text
  if (patch.assigneeId !== undefined) set.assigneeId = doc.assigneeId
  if (patch.done !== undefined) {
    set.done = doc.done
    set.doneBy = doc.doneBy
  }
  const res = await scope.updateOne('todos', { _id: todoId }, { $set: set })
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toTodoView(doc)
}

export async function deleteTodo(tripId: string, todoId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const res = await tripScope(userId, trip).deleteOne('todos', { _id: todoId })
  if (res.deletedCount === 0) throw gone()
  await bumpRev(trip._id)
}

/** Reopens every done task of one list (AC-12). The shared list change is for the whole group. */
export async function reopenTodos(tripId: string, userId: string, list: TodoList): Promise<{ changed: number }> {
  const trip = await requireTripMember(userId, tripId)
  const res = await todos.updateMany(
    // The owner comes from the session, so only the shared list or your own can match.
    { tripId: trip._id, ownerId: ownerOf(list, userId), done: true },
    { $set: { done: false, doneBy: null, updatedAt: nowIso(), updatedBy: userId } },
  )
  if (res.modifiedCount > 0) await bumpRev(trip._id)
  return { changed: res.modifiedCount }
}

/**
 * Cleans up after a member leaves or is removed (AC-15): their personal tasks
 * go, and they are cleared as assignee on shared tasks. Returns whether
 * anything changed, so the caller can bump the revision.
 */
export async function removeLeaverTodos(tripId: string, userId: string): Promise<boolean> {
  const deleted = await todos.deleteMany({ tripId, ownerId: userId })
  const cleared = await todos.updateMany(
    { tripId, ownerId: null, assigneeId: userId },
    { $set: { assigneeId: null, updatedAt: nowIso() } },
  )
  return deleted.deletedCount + cleared.modifiedCount > 0
}
