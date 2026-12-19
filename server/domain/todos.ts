import { todoDoc, type PatchTodoInput, type TodoDoc, type TodoList } from '../../shared/schema/index.js'
import { ApiError } from '../errors.js'

/**
 * Pure to do rules for spec 0014: no database. server/todos/todos.ts reads and
 * writes through tripScope and calls these; the app runs them too so a change
 * shows at once offline.
 */

type Create = { id: string; list: TodoList; text: string; assigneeId: string | null; done?: boolean }
type Patch = { text?: string; assigneeId?: string | null; done?: boolean }

export const NOT_A_MEMBER = 'That person is not on this trip'
export const NO_ASSIGNEE_ON_MINE = 'Only the shared list can give a task to someone'

export function checkAssignee(list: TodoList, assigneeId: string | null, memberIds: readonly string[]): void {
  if (assigneeId === null) return
  if (list === 'mine') throw new ApiError('validation_error', NO_ASSIGNEE_ON_MINE, { assigneeId: NO_ASSIGNEE_ON_MINE })
  if (!memberIds.includes(assigneeId))
    throw new ApiError('validation_error', NOT_A_MEMBER, { assigneeId: NOT_A_MEMBER })
}

/** A new task. */
export function newTodoDoc(
  input: Create,
  tripId: string,
  userId: string,
  memberIds: readonly string[],
  sortKey: string,
  now: string,
): TodoDoc {
  checkAssignee(input.list, input.assigneeId, memberIds)
  return todoDoc.parse({
    _id: input.id,
    tripId,
    ownerId: input.list === 'mine' ? userId : null,
    text: input.text,
    assigneeId: input.assigneeId,
    done: input.done ?? false,
    doneBy: input.done ? userId : null,
    sortKey,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  })
}

/** The task after a change. Ticking sets `doneBy` to the person who ticked; unticking clears it (AC-3). */
export function applyTodoPatch(
  old: TodoDoc,
  patch: Patch,
  userId: string,
  memberIds: readonly string[],
  now: string,
): TodoDoc {
  const list: TodoList = old.ownerId === null ? 'shared' : 'mine'
  if (patch.assigneeId !== undefined) checkAssignee(list, patch.assigneeId, memberIds)
  const next: TodoDoc = { ...old, updatedAt: now, updatedBy: userId }
  if (patch.text !== undefined) next.text = patch.text
  if (patch.assigneeId !== undefined) next.assigneeId = patch.assigneeId
  if (patch.done !== undefined) {
    next.done = patch.done
    next.doneBy = patch.done ? userId : null
  }
  return todoDoc.parse(next)
}

export type { PatchTodoInput }
