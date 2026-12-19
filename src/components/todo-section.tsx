import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { CheckList, type ListKind } from '@/components/check-list'
import { ErrorState } from '@/components/empty-state'
import { TodoSheet } from '@/components/todo-parts'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { todosQuery, todoUndoInput, useCreateTodo, useDeleteTodo, useUpdateTodo } from '@/lib/todos'
import { errorText, isLostAccess } from '@/lib/trips'
import type { TodoView } from '../../shared/schema/todos-api'
import { useTripView } from '@/routes/_app/trips/-trip-parts'

const UNDO_MS = 6000

/**
 * The To do section of Prep (spec 0014, spec 0018): a plain Shared or
 * Mine list, each entry with its checkbox, and a + to add to the list showing. Every change works offline through the queue.
 */
export function TodoSection({ tripId }: { tripId: string }) {
  const trip = useTripView(tripId)
  const queryClient = useQueryClient()
  const query = useQuery(todosQuery(tripId))
  const create = useCreateTodo(tripId)
  const update = useUpdateTodo(tripId)
  const del = useDeleteTodo(tripId)
  const [editing, setEditing] = React.useState<TodoView | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [list, setList] = React.useState<ListKind>('shared')

  // Losing access while here shows the trip's lost access screen.
  React.useEffect(() => {
    if (isLostAccess(query.error)) void queryClient.invalidateQueries({ queryKey: ['trip', tripId] })
  }, [query.error, queryClient, tripId])

  const items = React.useMemo(() => query.data ?? [], [query.data])
  const heading = (
    <h2 id="todos" className="scroll-mt-6 text-heading">
      To do
    </h2>
  )

  if (query.isPending) {
    return (
      <>
        {heading}
        <div role="status" aria-label="Loading" className="flex flex-col gap-3">
          <Skeleton className="h-11 rounded-sm" />
          <Skeleton className="h-11 rounded-sm" />
        </div>
      </>
    )
  }
  if (!query.data) {
    if (isLostAccess(query.error)) return null
    return (
      <>
        {heading}
        <ErrorState message={errorText(query.error)} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </>
    )
  }

  const find = (id: string) => items.find((x) => x.id === id)
  const current = editing ? (find(editing.id) ?? editing) : null

  const remove = (item: TodoView) => {
    setEditOpen(false)
    del.mutate(item.id, {
      onSuccess: () =>
        toast('Task deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => create.mutate(todoUndoInput(item), { onError: (e) => toast(errorText(e)) }),
          },
        }),
      onError: (e) => toast(errorText(e)),
    })
  }

  return (
    <>
      <CheckList
        id="todos"
        title="To do"
        addLabel="Add a task"
        list={list}
        onListChange={setList}
        rows={items.filter((x) => x.list === list).map((x) => ({ id: x.id, text: x.text, checked: x.done }))}
        onAdd={async (text) => {
          await create.mutateAsync({ id: uuidv7(), list, text })
        }}
        onToggle={(id) => {
          const x = find(id)
          if (x) update.mutate({ todoId: id, patch: { done: !x.done } }, { onError: (e) => toast(errorText(e)) })
        }}
        onOpen={(id) => {
          setEditing(find(id) ?? null)
          setEditOpen(true)
        }}
      />

      {current && (
        <TodoSheet
          open={editOpen}
          onOpenChange={setEditOpen}
          item={current}
          members={trip.members}
          onSave={async (patch) => {
            await update.mutateAsync({ todoId: current.id, patch })
          }}
          onDelete={() => remove(current)}
        />
      )}
    </>
  )
}
