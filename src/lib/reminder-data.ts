import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type { Reminder } from '../../shared/reminders'
import type { ReminderSettings, ReminderSettingsInput } from '../../shared/schema/reminder-settings'
import { api } from '@/lib/api'
import { defineOffline, NOTIFICATIONS_SCOPE, sendChange } from '@/lib/offline-queue'
import { queryClient } from '@/lib/query'
import { mergeReadKeys, readBatches } from '@/lib/reminder-rules'

/**
 * What the phone saves for reminders (spec 0012). The reminders themselves are
 * worked out from the saved trips (shared/reminders.ts); only your settings and
 * the keys you have read are saved here. Both are refreshed by the sync tick,
 * because saved queries never refetch on their own (spec 0011).
 */

export const SETTINGS_KEY = ['reminder-settings'] as const
export const READS_KEY = ['notification-reads'] as const

export const reminderSettingsQuery = queryOptions({
  queryKey: SETTINGS_KEY,
  queryFn: async (): Promise<ReminderSettings> => (await api['reminder-settings'].$get()).json(),
})

/** The keys of reminders you have read: cached plus the server's list plus keys still waiting to send. Never replaced. */
export const notificationReadsQuery = queryOptions({
  queryKey: READS_KEY,
  queryFn: async (): Promise<string[]> => {
    const res = await (await api.notifications.reads.$get({ query: {} })).json()
    return mergeReadKeys(
      queryClient.getQueryData<string[]>(READS_KEY),
      res.reads.map((r) => r.dedupeKey),
      new Date(),
    )
  },
})

/** Refreshes settings and read keys. Called at the end of each sync tick; failures are ignored (the next tick tries again). */
export async function refreshReminderState(qc: QueryClient): Promise<void> {
  await Promise.allSettled([
    qc.fetchQuery({ ...reminderSettingsQuery, staleTime: 0 }),
    qc.fetchQuery({ ...notificationReadsQuery, staleTime: 0 }),
  ])
}

/** Saves all settings with one full replace. Needs a connection (AC-10). */
export async function saveReminderSettings(qc: QueryClient, input: ReminderSettingsInput): Promise<ReminderSettings> {
  const saved = (await (await api['reminder-settings'].$put({ json: input })).json()) as ReminderSettings
  qc.setQueryData(SETTINGS_KEY, saved)
  return saved
}

/** Mutes or unmutes one trip with its own call, so a stale cache cannot overwrite other settings (AC-11). Needs a connection. */
export async function setTripMuted(qc: QueryClient, tripId: string, muted: boolean): Promise<ReminderSettings> {
  const res = await api['reminder-settings'].muted[':tripId'].$put({ param: { tripId }, json: { muted } })
  const saved = (await res.json()) as ReminderSettings
  qc.setQueryData(SETTINGS_KEY, saved)
  return saved
}

/* ---------------------------------------------------------------- read, through the offline queue */

interface ReadVars {
  reads: { type: Reminder['type']; dedupeKey: string }[]
}

const READ = ['notifications', 'read'] as const

function addKeys(qc: QueryClient, keys: readonly string[]) {
  qc.setQueryData<string[]>(READS_KEY, (old) => mergeReadKeys(old, keys, new Date()))
}

/**
 * One request per trip, in the shared `notifications` scope so a waiting read
 * never holds back a trip's sync (spec 0012). A refused read (you left the
 * trip) is dropped silently. Shows as read at once, even offline.
 */
defineOffline<ReadVars, void>({
  key: READ,
  run: async ({ tripId, reads }) => {
    await api.notifications.reads.$post({ json: { tripId, reads } })
  },
  apply: (qc, { reads }) =>
    addKeys(
      qc,
      reads.map((r) => r.dedupeKey),
    ),
  touches: () => [READS_KEY],
  describe: () => 'Mark reminders read',
  recordId: () => null,
  on404: 'done',
  scope: () => NOTIFICATIONS_SCOPE,
  onRefused: 'silent',
})

/** Marks reminders read: shown as read now, sent now or when the connection returns. */
export function markRemindersRead(qc: QueryClient, reminders: readonly Reminder[]): void {
  for (const batch of readBatches(reminders.filter((r) => !r.read))) {
    sendChange<ReadVars, void>(qc, READ, batch.tripId, { reads: batch.reads }).catch(() => undefined)
  }
}
