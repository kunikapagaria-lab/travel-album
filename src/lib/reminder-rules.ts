import type { Reminder } from '../../shared/reminders.js'

/**
 * Pure rules behind the reminder bell and toasts (spec 0012). No app imports,
 * so tests can import them.
 */

/** A reminder key ends with its due moment (`...:2026-12-20T04:00:00.000Z`), always 24 characters. */
const DUE_LEN = 24
/** Keys older than this can no longer show (a reminder lives at most 24 hours), so they are dropped from the saved list. */
const KEEP_KEYS_MS = 72 * 60 * 60 * 1000

function dueOf(key: string): number {
  return Date.parse(key.slice(-DUE_LEN))
}

/**
 * The read keys after a refresh: cached plus server, never replaced (a read
 * whose request lands after a refresh started must not come back unread). Keys
 * too old to matter are dropped so the list stays small.
 */
export function mergeReadKeys(cached: readonly string[] | undefined, server: readonly string[], now: Date): string[] {
  const floor = now.getTime() - KEEP_KEYS_MS
  const out = new Set<string>()
  for (const k of [...(cached ?? []), ...server]) {
    const due = dueOf(k)
    // A key whose time cannot be read is kept: better a stale entry than an un-read reminder.
    if (Number.isNaN(due) || due >= floor) out.add(k)
  }
  return [...out]
}

/** What a reminder is about, apart from its due moment: a changed lead time makes a new key for the same identity. */
export const reminderIdentity = (r: Pick<Reminder, 'type' | 'tripId' | 'ref'>): string =>
  `${r.type}:${r.tripId}:${r.ref.kind}:${'id' in r.ref ? r.ref.id : ''}:${r.ref.day}`

export type ToastPlan = { kind: 'none' } | { kind: 'one'; reminder: Reminder } | { kind: 'many'; count: number }

/**
 * What to toast (AC-7): unread due reminders not yet toasted. One shows its
 * own text, two or more show one "N reminders" toast. `suppress` holds
 * identities that were already showing before a settings change: their
 * replacements count as toasted, though they stay unread.
 */
export function planToasts(
  reminders: readonly Reminder[],
  toasted: ReadonlySet<string>,
  suppress: ReadonlySet<string> = new Set(),
): { plan: ToastPlan; toastedNow: string[] } {
  const fresh = reminders.filter((r) => !r.read && !toasted.has(r.key))
  const quiet = fresh.filter((r) => suppress.has(reminderIdentity(r)))
  const loud = fresh.filter((r) => !suppress.has(reminderIdentity(r)))
  const toastedNow = [...quiet, ...loud].map((r) => r.key)
  if (loud.length === 0) return { plan: { kind: 'none' }, toastedNow }
  if (loud.length === 1) return { plan: { kind: 'one', reminder: loud[0]! }, toastedNow }
  return { plan: { kind: 'many', count: loud.length }, toastedNow }
}

/** "3 reminders" */
export const manyText = (count: number) => `${count} reminders`

/** Groups reminders by trip, keeping the order inside each group and the order trips first appear. */
export function groupByTrip(list: readonly Reminder[]): { tripId: string; tripName: string; reminders: Reminder[] }[] {
  const groups = new Map<string, { tripId: string; tripName: string; reminders: Reminder[] }>()
  for (const r of list) {
    const g = groups.get(r.tripId) ?? { tripId: r.tripId, tripName: r.tripName, reminders: [] }
    g.reminders.push(r)
    groups.set(r.tripId, g)
  }
  return [...groups.values()]
}

export interface ReadBatch {
  tripId: string
  reads: { type: Reminder['type']; dedupeKey: string }[]
}

/** The reads to send, one batch per trip and at most `size` keys each (AC-9). */
export function readBatches(list: readonly Reminder[], size = 100): ReadBatch[] {
  const out: ReadBatch[] = []
  for (const g of groupByTrip(list)) {
    for (let i = 0; i < g.reminders.length; i += size) {
      out.push({
        tripId: g.tripId,
        reads: g.reminders.slice(i, i + size).map((r) => ({ type: r.type, dedupeKey: r.key })),
      })
    }
  }
  return out
}
