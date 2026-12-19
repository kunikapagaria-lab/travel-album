import {
  useMutationState,
  useQueryClient,
  type Mutation,
  type MutationKey,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { liveQuery } from 'dexie'
import * as React from 'react'
import { toast } from 'sonner'
import { v7 as uuidv7 } from 'uuid'
import { ApiRequestError } from '@/lib/api'
import { isNetworkError, retryDelay, shouldRetry } from '@/lib/replay-rules'
import { deviceDb, type FailedChange } from '@/lib/device-store'
import { queryClient, setMutationErrorHandler } from '@/lib/query'
import { markForRefresh } from '@/lib/sync-rules'
import { TRIP_NOT_FOUND } from '../../shared/errors'

/**
 * The queue of changes that wait for a signal (spec 0011, milestone 2).
 *
 * Each kind of change is registered once with `defineOffline`, under a key of
 * kind plus action (`['items', 'create']`). Its variables always carry
 * `tripId`, and it runs in the scope `trip:<tripId>`, so changes to one trip
 * send one at a time in the order you made them (AC-7) and a restored change
 * still knows its trip after a reload.
 *
 * A change you make online that fails straight away is handled by the screen
 * as before (the form shows the error). A change that had to wait (offline,
 * a network failure, or restored after a reload) is "queued": when it later
 * fails, the rules below decide (AC-10, AC-11), and the screen is never rolled
 * back to an old snapshot.
 */

export type WithTrip<V> = V & { tripId: string }

/** The one scope for reminder reads (spec 0012): a waiting read must never hold back a trip's sync. */
export const NOTIFICATIONS_SCOPE = { id: 'notifications' } as const

export interface OfflineDef<V, R> {
  key: readonly [string, string]
  /** Sends the change. */
  run: (vars: WithTrip<V>) => Promise<R>
  /** Shows the change on screen at once. Throw an ApiRequestError to refuse it (offline validation). */
  apply?: (qc: QueryClient, vars: WithTrip<V>) => void
  /** The cached lists this change touches: snapshotted before `apply`, put back if it fails while you watch. */
  touches: (vars: WithTrip<V>) => QueryKey[]
  /** Stores the server's answer. */
  saved?: (qc: QueryClient, result: R, vars: WithTrip<V>) => void
  /** "Edit 'Louvre visit'": for the toast and the Didn't sync list. */
  describe: (qc: QueryClient, vars: WithTrip<V>) => string
  /** The record this change is about, so later changes to it follow a failed one (AC-11). */
  recordId: (vars: WithTrip<V>) => string | null
  /** What a 404 on replay means: an edit to a record deleted meanwhile is dropped with a toast (AC-10). */
  on404: 'drop' | 'done'
  /** The queue scope. Default: the change's trip (`trip:<tripId>`). */
  scope?: (vars: WithTrip<V>) => { id: string }
  /** `silent`: a refused change (400, 403, 404) is dropped with no toast, no Didn't sync row and no screen rollback (reminder reads). */
  onRefused?: 'silent'
}

type AnyDef = OfflineDef<unknown, unknown>
type AnyMutation = Mutation<unknown, unknown, unknown, unknown>

const defs = new Map<string, AnyDef>()
const keyId = (key: MutationKey) => key.join('/')

export const tripScope = (tripId: string) => ({ id: `trip:${tripId}` })

export { isNetworkError, retryDelay, shouldRetry }

interface Snapshot {
  before: [QueryKey, unknown][]
}

export function defineOffline<V, R>(def: OfflineDef<V, R>) {
  const d = def as unknown as AnyDef
  defs.set(keyId(def.key), d)
  queryClient.setMutationDefaults(def.key, {
    mutationFn: (vars: unknown) => d.run(vars as WithTrip<unknown>),
    retry: shouldRetry,
    retryDelay,
    onMutate: async (vars: unknown): Promise<Snapshot> => {
      const v = vars as WithTrip<unknown>
      const keys = d.touches(v)
      await Promise.all(keys.map((queryKey) => queryClient.cancelQueries({ queryKey })))
      const before = keys.map((k) => [k, queryClient.getQueryData(k)] as [QueryKey, unknown])
      d.apply?.(queryClient, v)
      return { before }
    },
    onSuccess: (result: unknown, vars: unknown) => d.saved?.(queryClient, result, vars as WithTrip<unknown>),
    onError: (error: unknown, vars: unknown, ctx: unknown) => {
      const v = vars as WithTrip<unknown>
      // A refused reminder read just stays read on this phone and never touches the trip (spec 0012).
      if (d.onRefused === 'silent') return
      // What the screen shows may no longer match the server: the next sync downloads the trip again.
      markForRefresh(queryClient, v.tripId)
      // A queued change never rolls the screen back to an old snapshot (AC-11).
      if (queuedVars.has(vars as object)) return
      const snap = ctx as Snapshot | undefined
      for (const [k, data] of snap?.before ?? []) queryClient.setQueryData(k, data)
      // Lost access: reload the trip so the lost access screen shows.
      if (error instanceof ApiRequestError && (error.status === 403 || error.status === 404)) {
        void queryClient.invalidateQueries({ queryKey: ['trip', v.tripId] })
      }
    },
    // No refetch here: once the trip's queue is empty the sync refreshes it (sync.ts, AC-14, AC-16).
  })
}

// ---------------------------------------------------------------- queued changes

/** Variables of changes that had to wait. Identity based, so restored ones count too. */
const queuedVars = new WeakSet<object>()

function markQueued(m: AnyMutation) {
  const v = m.state.variables
  if (v && typeof v === 'object') queuedVars.add(v)
}

const isQueued = (m: AnyMutation) => {
  const v = m.state.variables
  return !!v && typeof v === 'object' && queuedVars.has(v)
}

const waitsForSignal = (m: AnyMutation) =>
  m.state.isPaused || (m.state.failureCount > 0 && isNetworkError(m.state.failureReason))

/** Every change restored from the phone is a queued one. Call after the saved cache is back. */
export function markRestoredQueued() {
  for (const m of queryClient.getMutationCache().getAll()) markQueued(m as AnyMutation)
}

queryClient.getMutationCache().subscribe((event) => {
  if (event.type === 'updated' && waitsForSignal(event.mutation as AnyMutation))
    markQueued(event.mutation as AnyMutation)
})

/** True while a change to this trip waits or sends. The one helper sync and the trips list use (AC-16). */
export function hasWaitingChanges(tripId: string, qc: QueryClient = queryClient): boolean {
  return waitingTripIds(qc).has(tripId)
}

/** Every trip with a change waiting or sending, read once (sync checks this when a request starts). */
export function waitingTripIds(qc: QueryClient = queryClient): Set<string> {
  const ids = new Set<string>()
  for (const m of qc.getMutationCache().getAll()) {
    const scope = m.options.scope?.id
    if (m.state.status === 'pending' && scope?.startsWith('trip:')) ids.add(scope.slice('trip:'.length))
  }
  return ids
}

/**
 * Waiting changes dropped because their whole trip was gone (AC-10). The
 * sync counts them in the "no longer in this trip" toast (AC-15).
 */
const lostChanges = new Map<string, number>()

export function takeLostChanges(tripId: string): number {
  const n = lostChanges.get(tripId) ?? 0
  lostChanges.delete(tripId)
  return n
}

/**
 * Sends a registered change for a trip. Resolves with the server's answer when
 * it lands, or with `undefined` as soon as it has to wait for a signal, so a
 * sheet can close at once while offline (AC-6). Rejects only for an error the
 * screen should show (a refused form, a lost trip).
 */
export function sendChange<V, R>(
  qc: QueryClient,
  key: readonly [string, string],
  tripId: string,
  vars: V,
): Promise<R | undefined> {
  const variables = { ...vars, tripId } as WithTrip<V>
  const scope = defs.get(keyId(key))?.scope?.(variables) ?? tripScope(tripId)
  const m = qc.getMutationCache().build(qc, { mutationKey: key, scope }) as unknown as AnyMutation
  const result = m.execute(variables) as Promise<R>
  return new Promise<R | undefined>((resolve, reject) => {
    let done = false
    const finish = (fn: () => void) => {
      if (done) return
      done = true
      unsubscribe()
      fn()
    }
    const unsubscribe = qc.getMutationCache().subscribe((event) => {
      if (event.mutation === (m as unknown) && waitsForSignal(m)) finish(() => resolve(undefined))
    })
    if (waitsForSignal(m)) finish(() => resolve(undefined))
    result.then(
      (r) => finish(() => resolve(r)),
      (e) => finish(() => reject(e)),
    )
  })
}

/** A change hook for screens: `mutateAsync` resolves once saved or queued, `isPending` only while saving. */
export function useOfflineChange<V, R>(key: readonly [string, string], tripId: string) {
  const qc = useQueryClient()
  const [saving, setSaving] = React.useState(0)
  const mutateAsync = React.useCallback(
    async (vars: V): Promise<R | undefined> => {
      setSaving((n) => n + 1)
      try {
        return await sendChange<V, R>(qc, key, tripId, vars)
      } finally {
        setSaving((n) => n - 1)
      }
    },
    // key is a constant tuple per hook
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc, tripId],
  )
  const mutate = React.useCallback(
    (vars: V, opts?: { onSuccess?: (r: R | undefined) => void; onError?: (e: unknown) => void }) => {
      mutateAsync(vars).then(opts?.onSuccess, (e: unknown) => {
        if (opts?.onError) opts.onError(e)
      })
    },
    [mutateAsync],
  )
  return { mutateAsync, mutate, isPending: saving > 0 }
}

/** How many changes wait or send right now, for the status bar (AC-12). */
export function useWaitingCount(): number {
  // Waiting reminder reads are not changes to your trips, so they are not counted (spec 0012).
  return useMutationState({ filters: { status: 'pending' }, select: (m) => m.options.scope?.id }).filter(
    (id) => id !== NOTIFICATIONS_SCOPE.id,
  ).length
}

// ---------------------------------------------------------------- failure rules

const MAX_AUTH_RETRIES = 2
const authRetries = new WeakMap<object, number>()

/** Builds a change again with the same key, scope and variables, waiting for the next resume. */
function requeue(m: AnyMutation) {
  const vars = m.state.variables as object
  const again = queryClient
    .getMutationCache()
    .build(
      queryClient,
      { mutationKey: m.options.mutationKey, scope: m.options.scope },
      { ...m.state, status: 'pending', isPaused: true, error: null, failureCount: 0, failureReason: null },
    )
  markQueued(again as AnyMutation)
  queuedVars.add(vars)
}

function errorReason(e: unknown): { reason: string; status: number | null } {
  if (e instanceof ApiRequestError) {
    return { reason: e.status >= 500 ? 'Something went wrong on our side' : e.message, status: e.status }
  }
  return { reason: "Couldn't reach the server", status: null }
}

function defOf(m: AnyMutation): AnyDef | undefined {
  return m.options.mutationKey ? defs.get(keyId(m.options.mutationKey)) : undefined
}

function failedRow(m: AnyMutation, d: AnyDef | undefined, e: unknown, groupId: string | null): FailedChange {
  const vars = m.state.variables as WithTrip<unknown>
  const { reason, status } = errorReason(e)
  return {
    id: uuidv7(),
    tripId: vars.tripId,
    mutationKey: [...(m.options.mutationKey ?? [])],
    variables: vars,
    label: d?.describe(queryClient, vars) ?? 'A change',
    reason,
    status,
    failedAt: new Date().toISOString(),
    groupId,
  }
}

/**
 * Moves a refused change to Didn't sync, with any later waiting changes to the
 * same record grouped under it, so they don't show a misleading toast (AC-11).
 */
async function moveToFailed(m: AnyMutation, d: AnyDef | undefined, e: unknown) {
  const vars = m.state.variables as WithTrip<unknown>
  const root = failedRow(m, d, e, null)
  const rows = [root]
  const recordId = d?.recordId(vars) ?? null
  if (recordId) {
    const cache = queryClient.getMutationCache()
    const followers = cache
      .getAll()
      .filter(
        (f) => f !== (m as unknown) && f.state.status === 'pending' && f.options.scope?.id === m.options.scope?.id,
      )
      .filter((f) => {
        const fd = defOf(f as AnyMutation)
        return fd?.recordId(f.state.variables as WithTrip<unknown>) === recordId
      })
    for (const f of followers) {
      cache.remove(f)
      rows.push(failedRow(f as AnyMutation, defOf(f as AnyMutation), e, root.id))
    }
  }
  await deviceDb()
    .failedChanges.bulkPut(rows)
    .catch(() => undefined)
  toast(rows.length === 1 ? `${root.label} didn't sync` : `${rows.length} changes didn't sync`)
}

/** Decides what happens when a queued change fails on replay (AC-10, AC-11, AC-4). */
function onQueuedError(error: unknown, m: AnyMutation) {
  if (!isQueued(m)) return
  const d = defOf(m)
  const vars = m.state.variables as WithTrip<unknown>

  if (error instanceof ApiRequestError && error.status === 401) {
    // Signed out on the server: keep the change for the same person's next sign in (AC-4).
    const tries = (authRetries.get(vars) ?? 0) + 1
    authRetries.set(vars, tries)
    if (tries <= MAX_AUTH_RETRIES) {
      requeue(m)
      void queryClient.invalidateQueries({ queryKey: ['session'] })
      return
    }
  }

  // A refused reminder read is dropped with nothing shown (spec 0012).
  if (d?.onRefused === 'silent' && error instanceof ApiRequestError && [400, 403, 404, 422].includes(error.status))
    return

  if (error instanceof ApiRequestError && error.status === 404) {
    if (d?.on404 === 'done') return
    // The whole trip is gone: no "deleted" toast; the sync removes the trip and says so (AC-15).
    if (error.message === TRIP_NOT_FOUND) {
      lostChanges.set(vars.tripId, (lostChanges.get(vars.tripId) ?? 0) + 1)
      return
    }
    toast(`${d?.describe(queryClient, vars) ?? 'That'} was deleted by someone else, your change wasn't saved`)
    return
  }

  void moveToFailed(m, d, error)
}

setMutationErrorHandler(onQueuedError)

// ---------------------------------------------------------------- Didn't sync list

export function useFailedChanges(): FailedChange[] {
  const [rows, setRows] = React.useState<FailedChange[]>([])
  React.useEffect(() => {
    const sub = liveQuery(() => deviceDb().failedChanges.orderBy('failedAt').toArray()).subscribe({
      next: setRows,
      error: () => setRows([]),
    })
    return () => sub.unsubscribe()
  }, [])
  return rows
}

function groupOf(rows: FailedChange[], rootId: string): FailedChange[] {
  return rows
    .filter((r) => r.id === rootId || r.groupId === rootId)
    .sort((a, b) => a.failedAt.localeCompare(b.failedAt))
}

/** Sends a failed change (and the changes grouped under it) again, in order (AC-11). */
export async function retryFailed(rootId: string) {
  const all = await deviceDb().failedChanges.toArray()
  const group = groupOf(all, rootId)
  await deviceDb().failedChanges.bulkDelete(group.map((r) => r.id))
  for (const row of group) {
    const vars = row.variables as WithTrip<unknown>
    const scope = defs.get(keyId(row.mutationKey))?.scope?.(vars) ?? tripScope(row.tripId)
    const m = queryClient.getMutationCache().build(queryClient, { mutationKey: row.mutationKey, scope })
    queuedVars.add(vars as object)
    void m.execute(vars).catch(() => undefined)
  }
}

/** Drops a failed change and its group. The screen keeps what it shows until the next sync (AC-11). */
export async function discardFailed(rootId: string) {
  const all = await deviceDb().failedChanges.toArray()
  await deviceDb().failedChanges.bulkDelete(groupOf(all, rootId).map((r) => r.id))
}

/** Failed changes of a trip you are no longer in go with it (AC-15). */
export async function forgetFailedForTrip(tripId: string) {
  await deviceDb().failedChanges.where('tripId').equals(tripId).delete()
}
