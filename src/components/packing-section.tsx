import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { CheckList, type ListKind } from '@/components/check-list'
import { ErrorState } from '@/components/empty-state'
import { PackingItemSheet } from '@/components/packing-parts'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import {
  sectionsOn,
  packingQuery,
  undoInput,
  useCreatePacking,
  useDeletePacking,
  useUpdatePacking,
} from '@/lib/packing'
import { errorText, isLostAccess } from '@/lib/trips'
import type { PackingItemView } from '../../shared/schema/packing-api'
import { useTripView } from '@/routes/_app/trips/-trip-parts'

const UNDO_MS = 6000

/**
 * The Packing section of Prep (spec 0013, spec 0018): a plain Shared or
 * Mine list, each entry with its checkbox, and a + to add to the list showing. Every change works offline through the queue.
 */
export function PackingSection({ tripId }: { tripId: string }) {
  const trip = useTripView(tripId)
  const queryClient = useQueryClient()
  const query = useQuery(packingQuery(tripId))
  const create = useCreatePacking(tripId)
  const update = useUpdatePacking(tripId)
  const del = useDeletePacking(tripId)
  const [editing, setEditing] = React.useState<PackingItemView | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [list, setList] = React.useState<ListKind>('shared')

  // Losing access while here shows the trip's lost access screen.
  React.useEffect(() => {
    if (isLostAccess(query.error)) void queryClient.invalidateQueries({ queryKey: ['trip', tripId] })
  }, [query.error, queryClient, tripId])

  const items = React.useMemo(() => query.data ?? [], [query.data])
  const heading = (
    <h2 id="packing" className="scroll-mt-6 text-heading">
      Packing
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

  const remove = (item: PackingItemView) => {
    setEditOpen(false)
    del.mutate(item.id, {
      onSuccess: () =>
        toast('Item deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => create.mutate(undoInput(item), { onError: (e) => toast(errorText(e)) }),
          },
        }),
      onError: (e) => toast(errorText(e)),
    })
  }

  return (
    <>
      <CheckList
        id="packing"
        title="Packing"
        addLabel="Add an item"
        list={list}
        onListChange={setList}
        rows={items.filter((x) => x.list === list).map((x) => ({ id: x.id, text: x.text, checked: x.packed }))}
        onAdd={async (text) => {
          await create.mutateAsync({ id: uuidv7(), list, text, section: null })
        }}
        onToggle={(id) => {
          const x = find(id)
          if (x) update.mutate({ itemId: id, patch: { packed: !x.packed } }, { onError: (e) => toast(errorText(e)) })
        }}
        onOpen={(id) => {
          setEditing(find(id) ?? null)
          setEditOpen(true)
        }}
      />

      {current && (
        <PackingItemSheet
          open={editOpen}
          onOpenChange={setEditOpen}
          item={current}
          sections={sectionsOn(items, current.list)}
          members={trip.members}
          onSave={async (patch) => {
            await update.mutateAsync({ itemId: current.id, patch })
          }}
          onDelete={() => remove(current)}
        />
      )}
    </>
  )
}
