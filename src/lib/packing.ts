import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type {
  BulkPackingInput,
  CreatePackingInput,
  PackingItemView,
  PackingList,
  PatchPackingInput,
} from '../../shared/schema/packing-api'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import { applyBulkPacking, applyCreatePacking, applyUntickPacking, applyUpdatePacking } from '@/lib/optimistic'
import { noRetryOnLostAccess } from '@/lib/trips'

export * from '@/lib/packing-rules'

/**
 * The packing lists in the app (spec 0013). Query key ['packing', tripId]: one
 * list holds your shared items and your own, and feeds both tabs.
 */

const key = (tripId: string) => ['packing', tripId] as const

export const packingQuery = (tripId: string) =>
  queryOptions({
    queryKey: key(tripId),
    queryFn: async (): Promise<PackingItemView[]> =>
      (await api.trips[':id'].packing.$get({ param: { id: tripId } })).json(),
    retry: noRetryOnLostAccess,
  })

/** 404 on an item means a companion deleted it (AC-17). */
export const isPackingGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

function upsertMany(queryClient: QueryClient, tripId: string, rows: readonly PackingItemView[]) {
  const ids = new Set(rows.map((r) => r.id))
  queryClient.setQueryData<PackingItemView[]>(key(tripId), (old) => [
    ...(old ?? []).filter((x) => !ids.has(x.id)),
    ...rows,
  ])
}

const textOf = (qc: QueryClient, tripId: string, itemId: string) =>
  qc.getQueryData<PackingItemView[]>(key(tripId))?.find((x) => x.id === itemId)?.text

const named = (text: string | undefined, what: string) => (text ? `${what} '${text}'` : `${what} an item`)

/* Packing changes go through the offline queue (spec 0011), so every one works with no signal (AC-17). */

const CREATE = ['packing', 'create'] as const
defineOffline<CreatePackingInput, PackingItemView>({
  key: CREATE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].packing.$post({ param: { id: tripId }, json: input })).json() as Promise<PackingItemView>,
  apply: (qc, { tripId, ...input }) => applyCreatePacking(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsertMany(qc, tripId, [item]),
  describe: (_qc, v) => `Add '${v.text.trim()}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

const BULK = ['packing', 'bulk'] as const
defineOffline<BulkPackingInput, PackingItemView[]>({
  key: BULK,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].packing.bulk.$post({ param: { id: tripId }, json: input })).json() as Promise<
      PackingItemView[]
    >,
  apply: (qc, { tripId, ...input }) => applyBulkPacking(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, items, { tripId }) => upsertMany(qc, tripId, items),
  describe: (_qc, v) => `Add ${v.items.length} ${v.items.length === 1 ? 'item' : 'items'}`,
  recordId: () => null,
  on404: 'done',
})

interface UpdateVars {
  itemId: string
  patch: PatchPackingInput
}
const UPDATE = ['packing', 'update'] as const
defineOffline<UpdateVars, PackingItemView>({
  key: UPDATE,
  run: async ({ tripId, itemId, patch }) =>
    (
      await api.trips[':id'].packing[':itemId'].$patch({ param: { id: tripId, itemId }, json: patch })
    ).json() as Promise<PackingItemView>,
  apply: (qc, { tripId, itemId, patch }) => applyUpdatePacking(qc, tripId, itemId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsertMany(qc, tripId, [item]),
  describe: (qc, v) =>
    named(textOf(qc, v.tripId, v.itemId), v.patch.packed === undefined ? 'Edit' : v.patch.packed ? 'Pack' : 'Unpack'),
  recordId: (v) => v.itemId,
  on404: 'drop',
})

interface DeleteVars {
  itemId: string
}
const DELETE = ['packing', 'delete'] as const
defineOffline<DeleteVars, void>({
  key: DELETE,
  run: async ({ tripId, itemId }) => {
    try {
      await api.trips[':id'].packing[':itemId'].$delete({ param: { id: tripId, itemId } })
    } catch (e) {
      if (!isPackingGone(e)) throw e
    }
  },
  apply: (qc, { tripId, itemId }) =>
    qc.setQueryData<PackingItemView[]>(key(tripId), (old) => old?.filter((x) => x.id !== itemId)),
  touches: ({ tripId }) => [key(tripId)],
  describe: (qc, v) => named(textOf(qc, v.tripId, v.itemId), 'Delete'),
  recordId: (v) => v.itemId,
  on404: 'done',
})

interface UntickVars {
  list: PackingList
}
const UNTICK = ['packing', 'untick'] as const
defineOffline<UntickVars, { changed: number }>({
  key: UNTICK,
  run: async ({ tripId, list }) =>
    (await api.trips[':id'].packing.untick.$post({ param: { id: tripId }, json: { list } })).json() as Promise<{
      changed: number
    }>,
  apply: (qc, { tripId, list }) => applyUntickPacking(qc, tripId, list),
  touches: ({ tripId }) => [key(tripId)],
  describe: (_qc, v) => (v.list === 'shared' ? 'Untick all on the shared list' : 'Untick all on your list'),
  recordId: () => null,
  on404: 'done',
})

export const useCreatePacking = (tripId: string) =>
  useOfflineChange<CreatePackingInput, PackingItemView>(CREATE, tripId)
export const useBulkPacking = (tripId: string) => useOfflineChange<BulkPackingInput, PackingItemView[]>(BULK, tripId)
export const useUpdatePacking = (tripId: string) => useOfflineChange<UpdateVars, PackingItemView>(UPDATE, tripId)
export const useUntickPacking = (tripId: string) => useOfflineChange<UntickVars, { changed: number }>(UNTICK, tripId)

/** Removes it from the list at once (AC-11). */
export function useDeletePacking(tripId: string) {
  const change = useOfflineChange<DeleteVars, void>(DELETE, tripId)
  return {
    isPending: change.isPending,
    mutate: (itemId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ itemId }, opts),
  }
}

/** Undo after a delete: create it again with the same id and fields, including whether it was packed (AC-11). */
export function undoInput(item: PackingItemView): CreatePackingInput {
  return {
    id: item.id,
    list: item.list,
    text: item.text,
    section: item.section,
    assigneeId: item.assigneeId,
    packed: item.packed,
  }
}
