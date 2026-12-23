import { onlineManager, type QueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'
import type { SyncResponse, TripCard, TripView } from '../../shared/schema/index'
import { api, ApiRequestError } from '@/lib/api'
import { deviceDb } from '@/lib/device-store'
import { requestFileSync } from '@/lib/offline-files'
import { refreshReminderState } from '@/lib/reminder-data'
import { takeLostChanges, waitingTripIds } from '@/lib/offline-queue'
import { queryClient } from '@/lib/query'
import { readLastUser } from '@/lib/session'
import { haveFrom, mergeTripCards, SYNC_REVS_KEY, type Revs } from '@/lib/sync-rules'

/**
 * The phone's one refresh path (spec 0011, AC-14 to AC-16). A sync asks
 * POST /api/sync with the revision held per trip, stores full data for trips
 * that changed, merges the trips list, and removes trips you are no longer in.
 * Screens never refetch saved data on their own (offline-cache.ts turns that off).
 *
 * It runs when the app opens, when you come back to it, when the connection
 * returns, after the queue finishes sending, and every 2 minutes on screen.
 * A trip with changes waiting or sending is never overwritten and never
 * treated as gone; it refreshes on the sync after its queue empties.
 */

const EVERY_MS = 2 * 60_000
const DEBOUNCE_MS = 250

let inFlight: Promise<void> | null = null
let runAgain = false
let debounce: ReturnType<typeof setTimeout> | null = null

// ---------------------------------------------------------------- "Syncing…" flag (AC-12)

let syncing = false
const listeners = new Set<() => void>()

function setSyncing(next: boolean) {
  syncing = next
  for (const l of listeners) l()
}

/** True while a sync request is in flight, for the status bar. */
export function useSyncing(): boolean {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => syncing,
  )
}

// ---------------------------------------------------------------- running a sync

/** Asks for a sync soon; several asks close together make one request. */
export function requestSync() {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => {
    debounce = null
    void runSync()
  }, DEBOUNCE_MS)
}

/** Runs a sync now, or once more after the one in flight. Offline or signed out, it does nothing. */
export function runSync(qc: QueryClient = queryClient): Promise<void> {
  if (!onlineManager.isOnline() || !readLastUser()) return Promise.resolve()
  if (inFlight) {
    runAgain = true
    return inFlight
  }
  inFlight = syncOnce(qc).finally(() => {
    inFlight = null
    setSyncing(false)
    if (runAgain) {
      runAgain = false
      void runSync(qc)
    }
  })
  return inFlight
}

async function syncOnce(qc: QueryClient) {
  setSyncing(true)
  const waitingAtStart = waitingTripIds(qc)
  const have = haveFrom(qc.getQueryData<Revs>(SYNC_REVS_KEY) ?? {}, (id) => waitingAtStart.has(id))

  let res: SyncResponse
  try {
    res = (await (await api.sync.$post({ json: { have } })).json()) as SyncResponse
  } catch (e) {
    // Signed out on the server: the session check clears saved data and keeps the queue (AC-4).
    if (e instanceof ApiRequestError && e.status === 401) void qc.invalidateQueries({ queryKey: ['session'] })
    // Anything else (no signal, a server error): keep what is saved, the next trigger tries again.
    return
  }
  await applySync(qc, res, waitingAtStart)
  // Your settings and what you have read follow your account (spec 0012, AC-8).
  await refreshReminderState(qc)
  // Ticket files follow the trip data, never before it (spec 0011, AC-17, AC-20).
  void requestFileSync(qc)
}

/** Stores a sync answer, skipping every trip that had changes waiting when the request started or has them now (AC-16). */
async function applySync(qc: QueryClient, res: SyncResponse, waitingAtStart: Set<string>) {
  const waitingNow = waitingTripIds(qc)
  const busy = (id: string) => waitingAtStart.has(id) || waitingNow.has(id)
  const fresh: Revs = {}

  for (const c of res.changed) {
    const id = c.trip.id
    if (busy(id)) continue
    const keys = [
      ['trip', id],
      ['items', id],
      ['bookings', id],
      ['contacts', id],
      ['packing', id],
      ['todos', id],
      ['money', id],
    ] as const
    await Promise.all(keys.map((queryKey) => qc.cancelQueries({ queryKey, exact: true })))
    qc.setQueryData(['trip', id], c.trip)
    qc.setQueryData(['items', id], c.items)
    qc.setQueryData(['bookings', id], c.bookings)
    qc.setQueryData(['contacts', id], c.contacts)
    qc.setQueryData(['packing', id], c.packing)
    qc.setQueryData(['todos', id], c.todos)
    qc.setQueryData(['money', id], c.money)
    fresh[id] = c.rev
  }
  qc.setQueryData<Revs>(SYNC_REVS_KEY, (old) => ({ ...old, ...fresh }))

  // A trip with changes waiting is never treated as gone (a trip created offline, AC-16).
  for (const id of res.gone) if (!busy(id)) await removeTripFromPhone(qc, id, { tellIfLost: true })

  const failedTrips = new Set(
    await deviceDb()
      .failedChanges.toArray()
      .then(
        (rows) => rows.map((r) => r.tripId),
        () => [],
      ),
  )
  await qc.cancelQueries({ queryKey: ['trips'], exact: true })
  const waitingAtMerge = waitingTripIds(qc)
  qc.setQueryData<TripCard[]>(['trips'], (cached) =>
    // Cards for trips with changes waiting, or refused changes still listed, stay as the phone has them.
    mergeTripCards(res.trips, cached, (id) => busy(id) || waitingAtMerge.has(id) || failedTrips.has(id)),
  )
}

/**
 * Removes a trip and everything saved for it from the phone (AC-15): its
 * data, its saved ticket files and their status, and its refused changes.
 * With `tellIfLost`, a toast says so when changes for it were waiting.
 */
export async function removeTripFromPhone(qc: QueryClient, id: string, opts: { tellIfLost?: boolean } = {}) {
  const name =
    qc.getQueryData<TripCard[]>(['trips'])?.find((t) => t.id === id)?.name ??
    qc.getQueryData<TripView>(['trip', id])?.name
  const db = deviceDb()
  const failed = await db.failedChanges
    .where('tripId')
    .equals(id)
    .count()
    .catch(() => 0)
  const lost = failed + takeLostChanges(id)

  qc.setQueryData<TripCard[]>(['trips'], (old) => old?.filter((t) => t.id !== id))
  qc.setQueryData<Revs>(SYNC_REVS_KEY, (old) => {
    if (!old || !(id in old)) return old
    const { [id]: _drop, ...rest } = old
    return rest
  })
  for (const root of ['items', 'bookings', 'contacts', 'packing', 'todos', 'money'])
    qc.removeQueries({ queryKey: [root, id], exact: true })
  // Someone looking at the trip right now: reload it, so the "no longer in this trip" screen shows.
  const tripQuery = qc.getQueryCache().find({ queryKey: ['trip', id], exact: true })
  if (tripQuery && tripQuery.getObserversCount() > 0) void qc.invalidateQueries({ queryKey: ['trip', id], exact: true })
  else qc.removeQueries({ queryKey: ['trip', id], exact: true })

  await db
    .transaction('rw', [db.offlineFiles, db.fileStatus, db.failedChanges, db.fileOutbox], async () => {
      await db.offlineFiles.where('tripId').equals(id).delete()
      await db.fileStatus.where('tripId').equals(id).delete()
      await db.failedChanges.where('tripId').equals(id).delete()
      // Files waiting to upload to this trip's bookings (spec 0029, AC-11).
      await db.fileOutbox.where('tripId').equals(id).delete()
    })
    .catch(() => undefined)

  if (opts.tellIfLost && lost > 0) {
    const what = lost === 1 ? '1 change' : `${lost} changes`
    toast(`You're no longer in ${name ? `'${name}'` : 'a trip'}. ${what} waiting for it weren't saved.`)
  }
}

// ---------------------------------------------------------------- when to sync (AC-14)

let started = false

/** Starts the triggers once, from main.tsx. The first sync runs when the saved cache is back. */
export function startSyncLoop(qc: QueryClient = queryClient) {
  if (started) return
  started = true

  onlineManager.subscribe((online) => {
    if (online) requestSync()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync()
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') requestSync()
  }, EVERY_MS)

  // The queue finished sending: refresh the trips it touched.
  let waiting = 0
  qc.getMutationCache().subscribe(() => {
    const now = qc
      .getMutationCache()
      .getAll()
      .filter((m) => m.state.status === 'pending').length
    if (waiting > 0 && now === 0) requestSync()
    waiting = now
  })
}
