import { useQueries, useQuery } from '@tanstack/react-query'
import * as React from 'react'
import {
  deriveReminders,
  type Reminder,
  type ReminderBooking,
  type ReminderItem,
  type ReminderTrip,
} from '../../shared/reminders'
import { defaultReminderSettings } from '../../shared/schema/reminder-settings'
import { notificationReadsQuery, reminderSettingsQuery } from '@/lib/reminder-data'
import { reminderIdentity } from '@/lib/reminder-rules'
import { sessionQuery } from '@/lib/session'
import { tripsQuery } from '@/lib/trips'
import type { TripView } from '../../shared/schema/trip-api'

/**
 * The reminders showing right now, worked out on the phone from the saved
 * trips (spec 0012). Nothing here fetches trip data: a trip that is not saved
 * on this phone yet produces no reminders until it syncs.
 */

const TICK_MS = 30_000

/* One shared clock for every bell: ticks every 30 s while open, and again when the app returns to the screen (AC-7). */
let current = new Date()
const clockListeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function tick() {
  current = new Date()
  for (const l of clockListeners) l()
}
const onVisible = () => {
  if (document.visibilityState === 'visible') tick()
}

function subscribeClock(listener: () => void) {
  clockListeners.add(listener)
  if (clockListeners.size === 1) {
    tick()
    timer = setInterval(tick, TICK_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', tick)
  }
  return () => {
    clockListeners.delete(listener)
    if (clockListeners.size === 0) {
      if (timer) clearInterval(timer)
      timer = null
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', tick)
    }
  }
}

function useReminderClock(): Date {
  return React.useSyncExternalStore(
    subscribeClock,
    () => current,
    () => current,
  )
}

type TripData = {
  trip: TripView | undefined
  items: ReminderItem[] | undefined
  bookings: ReminderBooking[] | undefined
}

export interface RemindersState {
  userId: string | null
  /** Due reminders, newest first (read and unread). */
  reminders: Reminder[]
  unread: Reminder[]
  now: Date
}

export function useReminders(): RemindersState {
  const session = useQuery(sessionQuery)
  const userId = session.data?.user?.id ?? null
  const now = useReminderClock()

  // Observe what is saved; never fetch it here (the sync is the one refresh path).
  const trips = useQuery({ ...tripsQuery, enabled: false })
  const ids = React.useMemo(() => (trips.data ?? []).map((t) => t.id), [trips.data])
  const data = useQueries({
    // Keys only, never a query function: these observers read the saved data and cannot fetch.
    queries: ids.flatMap((id) => [
      { queryKey: ['trip', id], enabled: false },
      { queryKey: ['items', id], enabled: false },
      { queryKey: ['bookings', id], enabled: false },
    ]),
    combine: (results) =>
      ids.map((_, i): TripData => ({
        trip: results[i * 3]?.data as TripView | undefined,
        items: results[i * 3 + 1]?.data as ReminderItem[] | undefined,
        bookings: results[i * 3 + 2]?.data as ReminderBooking[] | undefined,
      })),
  })

  const settings = useQuery({ ...reminderSettingsQuery, enabled: userId !== null })
  const reads = useQuery({ ...notificationReadsQuery, enabled: userId !== null })

  const reminders = React.useMemo(() => {
    if (!userId) return []
    const reminderTrips: ReminderTrip[] = []
    const itemsByTrip: Record<string, ReminderItem[] | undefined> = {}
    const bookingsByTrip: Record<string, ReminderBooking[] | undefined> = {}
    ids.forEach((id, i) => {
      const d = data[i]
      if (!d?.trip) return
      reminderTrips.push(d.trip)
      itemsByTrip[id] = d.items
      bookingsByTrip[id] = d.bookings
    })
    return deriveReminders({
      trips: reminderTrips,
      itemsByTrip,
      bookingsByTrip,
      settings: settings.data ?? defaultReminderSettings(),
      readKeys: new Set(reads.data ?? []),
      userId,
      now,
    })
  }, [userId, ids, data, settings.data, reads.data, now])

  const unread = React.useMemo(() => reminders.filter((r) => !r.read), [reminders])
  return { userId, reminders, unread, now }
}

/* ---------------------------------------------------------------- the bell sheet's open state */

let sheetOpen = false
const sheetListeners = new Set<() => void>()

export function setReminderSheetOpen(open: boolean) {
  sheetOpen = open
  for (const l of sheetListeners) l()
}

export function useReminderSheetOpen(): boolean {
  return React.useSyncExternalStore(
    (l) => {
      sheetListeners.add(l)
      return () => sheetListeners.delete(l)
    },
    () => sheetOpen,
    () => false,
  )
}

/* ---------------------------------------------------------------- what was toasted (AC-7) */

/** Keys already toasted in this page load. In memory only: a reload may toast again. */
export const toastedKeys = new Set<string>()
/** Identities that were showing before a settings change: their replacements count as toasted. */
let suppressed = new Set<string>()

export function suppressToastsFor(showing: readonly Reminder[]) {
  suppressed = new Set(showing.map(reminderIdentity))
}

export function takeSuppressed(): Set<string> {
  const s = suppressed
  suppressed = new Set()
  return s
}
