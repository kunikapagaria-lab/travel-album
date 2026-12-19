import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type { BulkTodoInput, CreateTodoInput, PatchTodoInput, TodoList, TodoView } from '../../shared/schema/todos-api'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import { applyBulkTodos, applyCreateTodo, applyReopenTodos, applyUpdateTodo } from '@/lib/optimistic'
import { noRetryOnLostAccess } from '@/lib/trips'

export * from '@/lib/todo-rules'

/**
 * The to do lists in the app (spec 0014). Query key ['todos', tripId]: one
 * list holds your shared tasks and your own, and feeds both tabs.
 */

const key = (tripId: string) => ['todos', tripId] as const

export const todosQuery = (tripId: string) =>
  queryOptions({
    queryKey: key(tripId),
    queryFn: async (): Promise<TodoView[]> => (await api.trips[':id'].todos.$get({ param: { id: tripId } })).json(),
    retry: noRetryOnLostAccess,
  })

/** 404 on a task means a companion deleted it (AC-17). */
export const isTodoGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

function upsertMany(queryClient: QueryClient, tripId: string, rows: readonly TodoView[]) {
  const ids = new Set(rows.map((r) => r.id))
  queryClient.setQueryData<TodoView[]>(key(tripId), (old) => [...(old ?? []).filter((x) => !ids.has(x.id)), ...rows])
}

const textOf = (qc: QueryClient, tripId: string, todoId: string) =>
  qc.getQueryData<TodoView[]>(key(tripId))?.find((x) => x.id === todoId)?.text

const named = (text: string | undefined, what: string) => (text ? `${what} '${text}'` : `${what} a task`)

/* To do changes go through the offline queue (spec 0011), so every one works with no signal (AC-17). */

const CREATE = ['todos', 'create'] as const
defineOffline<CreateTodoInput, TodoView>({
  key: CREATE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].todos.$post({ param: { id: tripId }, json: input })).json() as Promise<TodoView>,
  apply: (qc, { tripId, ...input }) => applyCreateTodo(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsertMany(qc, tripId, [item]),
  describe: (_qc, v) => `Add '${v.text.trim()}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

const BULK = ['todos', 'bulk'] as const
defineOffline<BulkTodoInput, TodoView[]>({
  key: BULK,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].todos.bulk.$post({ param: { id: tripId }, json: input })).json() as Promise<TodoView[]>,
  apply: (qc, { tripId, ...input }) => applyBulkTodos(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, items, { tripId }) => upsertMany(qc, tripId, items),
  describe: (_qc, v) => `Add ${v.items.length} ${v.items.length === 1 ? 'task' : 'tasks'}`,
  recordId: () => null,
  on404: 'done',
})

interface UpdateVars {
  todoId: string
  patch: PatchTodoInput
}
const UPDATE = ['todos', 'update'] as const
defineOffline<UpdateVars, TodoView>({
  key: UPDATE,
  run: async ({ tripId, todoId, patch }) =>
    (
      await api.trips[':id'].todos[':todoId'].$patch({ param: { id: tripId, todoId }, json: patch })
    ).json() as Promise<TodoView>,
  apply: (qc, { tripId, todoId, patch }) => applyUpdateTodo(qc, tripId, todoId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsertMany(qc, tripId, [item]),
  describe: (qc, v) =>
    named(textOf(qc, v.tripId, v.todoId), v.patch.done === undefined ? 'Edit' : v.patch.done ? 'Tick' : 'Reopen'),
  recordId: (v) => v.todoId,
  on404: 'drop',
})

interface DeleteVars {
  todoId: string
}
const DELETE = ['todos', 'delete'] as const
defineOffline<DeleteVars, void>({
  key: DELETE,
  run: async ({ tripId, todoId }) => {
    try {
      await api.trips[':id'].todos[':todoId'].$delete({ param: { id: tripId, todoId } })
    } catch (e) {
      if (!isTodoGone(e)) throw e
    }
  },
  apply: (qc, { tripId, todoId }) =>
    qc.setQueryData<TodoView[]>(key(tripId), (old) => old?.filter((x) => x.id !== todoId)),
  touches: ({ tripId }) => [key(tripId)],
  describe: (qc, v) => named(textOf(qc, v.tripId, v.todoId), 'Delete'),
  recordId: (v) => v.todoId,
  on404: 'done',
})

interface ReopenVars {
  list: TodoList
}
const REOPEN = ['todos', 'reopen'] as const
defineOffline<ReopenVars, { changed: number }>({
  key: REOPEN,
  run: async ({ tripId, list }) =>
    (await api.trips[':id'].todos.reopen.$post({ param: { id: tripId }, json: { list } })).json() as Promise<{
      changed: number
    }>,
  apply: (qc, { tripId, list }) => applyReopenTodos(qc, tripId, list),
  touches: ({ tripId }) => [key(tripId)],
  describe: (_qc, v) => (v.list === 'shared' ? 'Reopen all done on the shared list' : 'Reopen all done on your list'),
  recordId: () => null,
  on404: 'done',
})

export const useCreateTodo = (tripId: string) => useOfflineChange<CreateTodoInput, TodoView>(CREATE, tripId)
export const useBulkTodos = (tripId: string) => useOfflineChange<BulkTodoInput, TodoView[]>(BULK, tripId)
export const useUpdateTodo = (tripId: string) => useOfflineChange<UpdateVars, TodoView>(UPDATE, tripId)
export const useReopenTodos = (tripId: string) => useOfflineChange<ReopenVars, { changed: number }>(REOPEN, tripId)

/** Removes it from the list at once (AC-11). */
export function useDeleteTodo(tripId: string) {
  const change = useOfflineChange<DeleteVars, void>(DELETE, tripId)
  return {
    isPending: change.isPending,
    mutate: (todoId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ todoId }, opts),
  }
}

/** Undo after a delete: create it again with the same id and fields, including whether it was done (AC-11). */
export function todoUndoInput(item: TodoView): CreateTodoInput {
  return { id: item.id, list: item.list, text: item.text, assigneeId: item.assigneeId, done: item.done }
}
