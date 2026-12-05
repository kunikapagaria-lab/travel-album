import { z } from 'zod'
import { uuid, userId } from '../primitives.js'
import { MAX_PASTE_ITEMS } from './packing-api.js'
import { todoText, type TodoDoc } from './todos.js'

/**
 * Request bodies and response shapes for the to do API (spec 0014). The app
 * checks the same schemas before it sends.
 */

export const TODO_LISTS = ['shared', 'mine'] as const
export const todoList = z.enum(TODO_LISTS)
export type TodoList = z.infer<typeof todoList>

export const createTodoInput = z.object({
  id: uuid,
  list: todoList,
  text: todoText,
  /** Shared list only; refused on Mine. */
  assigneeId: userId.nullable().default(null),
  /** Only Undo sends this, to bring a done task back done (AC-11). */
  done: z.boolean().default(false),
})
export type CreateTodoInput = z.input<typeof createTodoInput>

export const bulkTodoInput = z.object({
  list: todoList,
  items: z
    .array(z.object({ id: uuid, text: todoText }))
    .min(1, 'Nothing to add')
    .max(MAX_PASTE_ITEMS, `Paste at most ${MAX_PASTE_ITEMS} tasks at a time`),
})
export type BulkTodoInput = z.input<typeof bulkTodoInput>

export const patchTodoInput = z
  .object({
    text: todoText.optional(),
    assigneeId: userId.nullable().optional(),
    done: z.boolean().optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchTodoInput = z.input<typeof patchTodoInput>

export const reopenTodoInput = z.object({ list: todoList })
export type ReopenTodoInput = z.input<typeof reopenTodoInput>

/** A task as its reader sees it: `_id` as `id`, `list` instead of `ownerId`, no `tripId`. */
export type TodoView = Omit<TodoDoc, '_id' | 'tripId' | 'ownerId'> & {
  id: string
  list: TodoList
  /** The saved name of the person who ticked it when they have since left the trip (AC-3). */
  doneByName?: string
}

export function toTodoView(doc: TodoDoc, formerNames?: ReadonlyMap<string, string>): TodoView {
  const { _id, tripId: _trip, ownerId, ...rest } = doc
  const former = doc.doneBy ? formerNames?.get(doc.doneBy) : undefined
  return { id: _id, list: ownerId === null ? 'shared' : 'mine', ...rest, ...(former ? { doneByName: former } : {}) }
}
