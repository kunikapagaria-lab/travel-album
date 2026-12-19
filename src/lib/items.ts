import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type { CreateItemInput, DayDetailsInput, ItemView, PatchItemInput, TripView } from '../../shared/schema/index'
import type { CreateCategoryInput, SetDoneInput } from '../../shared/schema/item-api'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import { applyCreateItem, applyUpdateItem, patchTripView } from '@/lib/optimistic'
import { noRetryOnLostAccess, storeView } from '@/lib/trips'
import { optimisticKey } from '@/lib/plan'

/**
 * Itinerary data for the Plan tab (spec 0006). Query key ['items', tripId].
 * Saved on the phone and refreshed by the sync (spec 0011, AC-14), which
 * runs when you come back to the app and after changes finish sending.
 */

export const itemsQuery = (tripId: string) =>
  queryOptions({
    queryKey: ['items', tripId],
    queryFn: async (): Promise<ItemView[]> => (await api.trips[':id'].items.$get({ param: { id: tripId } })).json(),
    retry: noRetryOnLostAccess,
  })

/** 404 on an item means a companion deleted it (AC-14). */
export const isItemGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

const key = (tripId: string) => ['items', tripId] as const

function upsert(queryClient: QueryClient, tripId: string, item: ItemView) {
  queryClient.setQueryData<ItemView[]>(key(tripId), (old) =>
    old ? [...old.filter((x) => x.id !== item.id), item] : [item],
  )
}

/** A trip level change: store the server's view of the trip. */
const storeTrip = (qc: QueryClient, view: TripView) => storeView(qc, view)

const itemTitle = (qc: QueryClient, tripId: string, itemId: string) =>
  qc.getQueryData<ItemView[]>(key(tripId))?.find((x) => x.id === itemId)?.title

const named = (title: string | undefined, what: string) => (title ? `${what} '${title}'` : `${what} an item`)

/*
 * Every item change is registered once with the offline queue (spec 0011):
 * it shows at once, waits for a signal when offline, and sends in order.
 */

const CREATE = ['items', 'create'] as const
defineOffline<CreateItemInput, ItemView>({
  key: CREATE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].items.$post({ param: { id: tripId }, json: input })).json(),
  apply: (qc, { tripId, ...input }) => applyCreateItem(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, item),
  describe: (_qc, v) => `Add '${v.title}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface UpdateVars {
  itemId: string
  patch: PatchItemInput
}
const UPDATE = ['items', 'update'] as const
defineOffline<UpdateVars, ItemView>({
  key: UPDATE,
  run: async ({ tripId, itemId, patch }) =>
    (await api.trips[':id'].items[':itemId'].$patch({ param: { id: tripId, itemId }, json: patch })).json(),
  apply: (qc, { tripId, itemId, patch }) => applyUpdateItem(qc, tripId, itemId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, item),
  describe: (qc, v) => named(itemTitle(qc, v.tripId, v.itemId), 'Edit'),
  recordId: (v) => v.itemId,
  on404: 'drop',
})

interface DeleteVars {
  itemId: string
}
const DELETE = ['items', 'delete'] as const
/** Already gone counts as done (AC-14 of spec 0006). */
defineOffline<DeleteVars, void>({
  key: DELETE,
  run: async ({ tripId, itemId }) => {
    try {
      await api.trips[':id'].items[':itemId'].$delete({ param: { id: tripId, itemId } })
    } catch (e) {
      if (!isItemGone(e)) throw e
    }
  },
  apply: (qc, { tripId, itemId }) =>
    qc.setQueryData<ItemView[]>(key(tripId), (old) => old?.filter((x) => x.id !== itemId)),
  // Deleting an item unlinks contacts (spec 0009, AC-12).
  touches: ({ tripId }) => [key(tripId), ['contacts', tripId]],
  describe: (qc, v) => named(itemTitle(qc, v.tripId, v.itemId), 'Delete'),
  recordId: (v) => v.itemId,
  on404: 'done',
})

type DoneVars = { itemId: string } & SetDoneInput
const DONE = ['items', 'done'] as const
defineOffline<DoneVars, ItemView>({
  key: DONE,
  run: async ({ tripId, itemId, doneOverride }) =>
    (
      await api.trips[':id'].items[':itemId'].done.$put({ param: { id: tripId, itemId }, json: { doneOverride } })
    ).json(),
  apply: (qc, { tripId, itemId, doneOverride }) =>
    qc.setQueryData<ItemView[]>(key(tripId), (old) => old?.map((x) => (x.id === itemId ? { ...x, doneOverride } : x))),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, item),
  describe: (qc, v) => named(itemTitle(qc, v.tripId, v.itemId), 'Tick'),
  recordId: (v) => v.itemId,
  on404: 'drop',
})

export interface MoveVars {
  itemId: string
  beforeId: string | null
  afterId: string | null
  /** The day's untimed items in their new order, for the instant update. */
  order: ItemView[]
}
const MOVE = ['items', 'move'] as const
defineOffline<MoveVars, ItemView>({
  key: MOVE,
  run: async ({ tripId, itemId, beforeId, afterId }) =>
    (
      await api.trips[':id'].items[':itemId'].move.$post({ param: { id: tripId, itemId }, json: { beforeId, afterId } })
    ).json(),
  apply: (qc, { tripId, itemId, order }) => {
    const sortKey = optimisticKey(order, itemId)
    if (sortKey)
      qc.setQueryData<ItemView[]>(key(tripId), (old) => old?.map((x) => (x.id === itemId ? { ...x, sortKey } : x)))
  },
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, item),
  describe: (qc, v) => named(itemTitle(qc, v.tripId, v.itemId), 'Move'),
  recordId: (v) => v.itemId,
  on404: 'drop',
})

interface DayVars {
  day: string
  details: DayDetailsInput
}
const DAY = ['trip', 'day'] as const
defineOffline<DayVars, TripView>({
  key: DAY,
  run: async ({ tripId, day, details }) =>
    (await api.trips[':id'].days[':day'].$put({ param: { id: tripId, day }, json: details })).json(),
  apply: (qc, { tripId, day, details }) =>
    patchTripView(qc, tripId, (t) => {
      const old = t.days[day] ?? { title: '', note: '' }
      return { ...t, days: { ...t.days, [day]: { ...old, ...details } } }
    }),
  touches: ({ tripId }) => [['trip', tripId]],
  saved: (qc, view) => storeTrip(qc, view),
  describe: (_qc, v) => `Day details for ${v.day}`,
  recordId: (v) => `day:${v.day}`,
  on404: 'drop',
})

const CATEGORY = ['trip', 'category'] as const
defineOffline<CreateCategoryInput, TripView>({
  key: CATEGORY,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].categories.$post({ param: { id: tripId }, json: input })).json(),
  apply: (qc, { tripId, id, name, icon }) =>
    patchTripView(qc, tripId, (t) => ({
      ...t,
      categories: [...t.categories.filter((c) => c.id !== id), { id, name, icon }],
    })),
  touches: ({ tripId }) => [['trip', tripId]],
  saved: (qc, view) => storeTrip(qc, view),
  describe: (_qc, v) => `Add category '${v.name}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

export const useCreateItem = (tripId: string) => useOfflineChange<CreateItemInput, ItemView>(CREATE, tripId)
export const useUpdateItem = (tripId: string) => useOfflineChange<UpdateVars, ItemView>(UPDATE, tripId)
export const useSetDone = (tripId: string) => useOfflineChange<DoneVars, ItemView>(DONE, tripId)
export const useMoveItem = (tripId: string) => useOfflineChange<MoveVars, ItemView>(MOVE, tripId)
export const useSetDayDetails = (tripId: string) => useOfflineChange<DayVars, TripView>(DAY, tripId)
export const useAddCategory = (tripId: string) => useOfflineChange<CreateCategoryInput, TripView>(CATEGORY, tripId)

/** Removes the item from the list at once (AC-5). Takes the item id, as before. */
export function useDeleteItem(tripId: string) {
  const change = useOfflineChange<DeleteVars, void>(DELETE, tripId)
  return {
    isPending: change.isPending,
    mutateAsync: (itemId: string) => change.mutateAsync({ itemId }),
    mutate: (itemId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ itemId }, opts),
  }
}
