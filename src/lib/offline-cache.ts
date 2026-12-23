import type { Mutation, Query, QueryKey } from '@tanstack/react-query'
import type { PersistedClient, Persister, PersistQueryClientOptions } from '@tanstack/react-query-persist-client'
import { deviceDb, isQuotaError } from '@/lib/device-store'
import { NOTIFICATIONS_SCOPE } from '@/lib/offline-queue'
import { queryClient } from '@/lib/query'

/**
 * Saves the TanStack Query cache on the phone so trips open with no signal
 * (spec 0011, AC-3). Queries go to the `queryCache` row with a buster of user
 * plus app version; waiting changes go to the separate `pendingChanges` row,
 * tagged with the user, so an app update or an expired session never drops
 * them (AC-4, AC-5).
 */

/** Only trip data and the session are saved. Place photos and place search are not. */
const SAVED_ROOTS = new Set([
  'session',
  'trips',
  'trip',
  'items',
  'bookings',
  'contacts',
  'packing',
  'todos',
  'money',
  'syncRevs',
  // The last exchange rates, so an expense in another currency can start from them with no signal (spec 0028).
  'rates',
  // Reminder settings and the reminders you have read (spec 0012).
  'reminder-settings',
  'notification-reads',
])

/** Saved data the server owns, cleared when the server says you are signed out. */
const DATA_ROOTS = [...SAVED_ROOTS].filter((r) => r !== 'session')

export function isSavedQueryKey(key: QueryKey): boolean {
  return typeof key[0] === 'string' && SAVED_ROOTS.has(key[0])
}

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'dev'

export function cacheBuster(userId: string): string {
  return `${userId}:${APP_VERSION}`
}

/** A change is saved while it waits or sends, and only once its kind can be replayed after a reload. */
function shouldSaveMutation(m: Mutation): boolean {
  if (m.state.status !== 'pending') return false
  const key = m.options.mutationKey
  return key !== undefined && queryClient.getMutationDefaults(key).mutationFn !== undefined
}

const THROTTLE_MS = 1000

/**
 * The Dexie persister. `getUserId` names the person whose data this is (the
 * last person the server confirmed); with nobody, nothing is saved or restored.
 */
export function createDevicePersister(getUserId: () => string | null): Persister & { flush: () => Promise<void> } {
  let latest: PersistedClient | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let writing: Promise<void> = Promise.resolve()

  async function write(client: PersistedClient) {
    const userId = getUserId()
    if (!userId) return
    const now = new Date().toISOString()
    const queries: PersistedClient = {
      ...client,
      buster: cacheBuster(userId),
      clientState: { ...client.clientState, mutations: [] },
    }
    const save = () =>
      deviceDb().transaction('rw', deviceDb().queryCache, deviceDb().pendingChanges, async () => {
        await deviceDb().queryCache.put({ id: 'app', client: queries, buster: queries.buster, savedAt: now })
        await deviceDb().pendingChanges.put({
          id: 'app',
          userId,
          mutations: client.clientState.mutations,
          savedAt: now,
        })
      })
    try {
      await save()
    } catch (e) {
      if (!isQuotaError(e)) throw e
      // Trip data comes before ticket files: make room, then try once more (AC-19).
      await freeSpaceForCache()
      await save()
    }
  }

  function flush(): Promise<void> {
    if (timer) clearTimeout(timer)
    timer = null
    const client = latest
    latest = null
    if (!client) return writing
    writing = writing.then(() => write(client)).catch(() => undefined)
    return writing
  }

  return {
    persistClient(client) {
      latest = client
      timer ??= setTimeout(() => void flush(), THROTTLE_MS)
    },

    async restoreClient() {
      const userId = getUserId()
      if (!userId) return undefined
      const [cache, pending] = await Promise.all([
        deviceDb().queryCache.get('app'),
        deviceDb().pendingChanges.get('app'),
      ])
      const queries = cache && cache.buster === cacheBuster(userId) ? cache.client.clientState.queries : []
      // Restored changes wait for resumePausedMutations, whatever state they were saved in.
      const mutations =
        pending && pending.userId === userId
          ? pending.mutations.map((m) => ({ ...m, state: { ...m.state, isPaused: true } }))
          : []
      if (queries.length === 0 && mutations.length === 0) return undefined
      // The buster was checked above per part, so the library's own check always passes.
      return { timestamp: Date.now(), buster: '', clientState: { queries, mutations } }
    },

    async removeClient() {
      // Called when a restore fails. Only the data cache goes; waiting changes are never dropped here.
      latest = null
      await deviceDb().queryCache.delete('app')
    },

    flush,
  }
}

/** Options for PersistQueryClientProvider. */
export function persistOptions(persister: Persister): Omit<PersistQueryClientOptions, 'queryClient'> {
  return {
    persister,
    maxAge: Infinity,
    dehydrateOptions: {
      shouldDehydrateQuery: (q: Query) => q.state.status === 'success' && isSavedQueryKey(q.queryKey),
      shouldDehydrateMutation: shouldSaveMutation,
    },
  }
}

/**
 * Saved queries never expire from memory; sync and sign out keep them correct.
 * Saved trip data is never refetched by a screen on its own (focus, reconnect,
 * mount, a route prefetch): the sync is the one refresh path (spec 0011, AC-14).
 * A screen still fetches what the phone does not have yet.
 */
export function keepSavedQueries() {
  queryClient.setQueryDefaults(['session'], { gcTime: Infinity })
  for (const root of DATA_ROOTS) {
    queryClient.setQueryDefaults([root], {
      gcTime: Infinity,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
    })
  }
}

/** Writes the cache now (not on the throttle) when the app goes to the background or closes. */
export function flushOnHide(persister: { flush: () => Promise<void> }) {
  const flush = () => void persister.flush()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
  window.addEventListener('pagehide', flush)
}

/** Removes saved ticket files, trip furthest in the future first, so the data cache fits (AC-19). */
async function freeSpaceForCache() {
  const files = await deviceDb().offlineFiles.orderBy('keepUntil').reverse().primaryKeys()
  if (files.length === 0) return
  // Free about half, so the next few saves fit too.
  const drop = files.slice(0, Math.max(1, Math.ceil(files.length / 2)))
  await deviceDb().offlineFiles.bulkDelete(drop)
  await deviceDb().fileStatus.bulkPut(
    (await deviceDb().fileStatus.bulkGet(drop))
      .filter((s) => s !== undefined)
      .map((s) => ({
        ...s,
        state: 'skipped' as const,
        reason: 'Not enough space on this phone',
        at: new Date().toISOString(),
      })),
  )
}

/** How many changes are waiting or sending. */
export function waitingChangesCount(): number {
  // Waiting reminder reads are not changes to your trips (spec 0012).
  return queryClient
    .getMutationCache()
    .getAll()
    .filter((m) => m.state.status === 'pending' && m.options.scope?.id !== NOTIFICATIONS_SCOPE.id).length
}

/**
 * The server says you are signed out (AC-4): saved trip data, ticket files,
 * file statuses and failed changes go. Waiting changes stay for the same
 * person's next sign in.
 */
export async function clearSavedData() {
  for (const root of DATA_ROOTS) queryClient.removeQueries({ queryKey: [root] })
  const db = deviceDb()
  await db.transaction('rw', [db.queryCache, db.offlineFiles, db.fileStatus, db.failedChanges], async () => {
    await Promise.all([db.queryCache.clear(), db.offlineFiles.clear(), db.fileStatus.clear(), db.failedChanges.clear()])
  })
}

/** Explicit sign out, or another person signing in (AC-5): everything this feature stores goes. */
export async function clearEverything() {
  queryClient.getMutationCache().clear()
  queryClient.clear()
  const db = deviceDb()
  await db.transaction(
    'rw',
    [db.queryCache, db.pendingChanges, db.offlineFiles, db.fileStatus, db.failedChanges, db.photoSync, db.fileOutbox],
    async () => {
      await Promise.all([
        db.queryCache.clear(),
        db.pendingChanges.clear(),
        db.offlineFiles.clear(),
        db.fileStatus.clear(),
        db.failedChanges.clear(),
        // Album photo sync (spec 0022, AC-19): where the refresh stopped and the space last seen. Photos stay, keyed by account.
        db.photoSync.clear(),
        // Ticket files waiting to upload (spec 0029, AC-12): the sign out warning said they would go.
        db.fileOutbox.clear(),
      ])
    },
  )
}

/**
 * A person was confirmed by the server: waiting changes from someone else are
 * discarded; the same person's changes (kept through an expired session) send (AC-4).
 */
export async function adoptUser(userId: string) {
  const pending = await deviceDb().pendingChanges.get('app')
  if (pending && pending.userId !== userId) {
    queryClient.getMutationCache().clear()
    await deviceDb().pendingChanges.delete('app')
    return
  }
  void queryClient.resumePausedMutations()
}
