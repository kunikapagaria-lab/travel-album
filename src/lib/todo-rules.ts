import { LIMITS } from '../../shared/limits.js'
import { CAPS } from '../../shared/primitives.js'
import { MAX_PASTE_ITEMS } from '../../shared/schema/packing-api.js'
import type { TodoList, TodoView } from '../../shared/schema/todos-api.js'
import { pasteLines, type PasteResult } from './packing-rules.js'

/**
 * Pure to do screen rules (spec 0014): the open and done split, the count
 * line and paste parsing. No React, so tests can check them directly.
 */

export const TODO_LIST_LABEL: Record<TodoList, string> = { shared: 'Shared', mine: 'Mine' }

export interface TodoGroups {
  /** Open tasks in key order (AC-2). */
  open: TodoView[]
  /** Done tasks in key order (AC-3). */
  done: TodoView[]
  /** Tasks on the whole list, ignoring the filter (AC-1). */
  total: number
  doneCount: number
}

const byKey = (a: TodoView, b: TodoView) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)

/**
 * Splits one list into open and done. With `assignedTo` only tasks given to
 * that person stay in both, but the counts still cover the whole list (AC-5).
 */
export function groupTodos(all: readonly TodoView[], list: TodoList, assignedTo: string | null = null): TodoGroups {
  const onList = all.filter((x) => x.list === list)
  const shown = assignedTo ? onList.filter((x) => x.assigneeId === assignedTo) : onList
  return {
    open: shown.filter((x) => !x.done).sort(byKey),
    done: shown.filter((x) => x.done).sort(byKey),
    total: onList.length,
    doneCount: onList.filter((x) => x.done).length,
  }
}

/** "3 of 12 done" (AC-1). */
export const doneLine = (done: number, total: number) => `${done} of ${total} done`

/** How many more tasks a list can take before the limit (AC-13). */
export const todoRoomOn = (all: readonly TodoView[], list: TodoList) =>
  Math.max(0, LIMITS.todos - all.filter((x) => x.list === list).length)

export const todoLimitMessage = (list: TodoList) =>
  `${list === 'shared' ? 'The shared list' : 'Your list'} already has ${LIMITS.todos} tasks`

/**
 * Turns pasted text into tasks (AC-8). Nothing is added when a line is too
 * long, there are too many lines, or the list would pass its limit.
 */
export function parseTodoPaste(raw: string, room: number): PasteResult {
  const lines = pasteLines(raw)
  if (lines.length === 0) return { lines, problem: null }
  const long = lines.find((l) => l.length > CAPS.listText)
  if (long) return { lines, problem: `This line is over ${CAPS.listText} characters: "${long.slice(0, 40)}…"` }
  if (lines.length > MAX_PASTE_ITEMS)
    return { lines, problem: `Paste at most ${MAX_PASTE_ITEMS} tasks at a time; your paste has ${lines.length}` }
  if (lines.length > room) {
    return {
      lines,
      problem: `You can add ${room} more ${room === 1 ? 'task' : 'tasks'} to this list; your paste has ${lines.length}`,
    }
  }
  return { lines, problem: null }
}

/** "1 task" or "12 tasks". */
export const taskCount = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`
