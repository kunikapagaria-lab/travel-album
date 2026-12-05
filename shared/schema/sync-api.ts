import { z } from 'zod'
import { uuid } from '../primitives.js'
import type { BookingView } from './booking-api.js'
import type { ContactView } from './contact-api.js'
import type { ItemView } from './item-api.js'
import type { PackingItemView } from './packing-api.js'
import type { MoneyView } from './money-api.js'
import type { TodoView } from './todos-api.js'
import type { TripCard, TripView } from './trip-api.js'

/**
 * POST /api/sync (spec 0011, AC-14). The phone sends the revision it holds per
 * trip, leaving out trips with changes still waiting to send.
 */
export const syncInput = z.object({
  have: z
    .record(uuid, z.number().int().min(0))
    .refine((h) => Object.keys(h).length <= 1000, 'Too many trips in one sync'),
})
export type SyncInput = z.infer<typeof syncInput>

/** One trip whose revision differs from what the phone holds, with everything the phone saves for it. */
export interface SyncedTrip {
  trip: TripView
  items: ItemView[]
  bookings: BookingView[]
  contacts: ContactView[]
  /** Shared items plus the caller's own, never anyone else's (spec 0013, AC-14, AC-18). */
  packing: PackingItemView[]
  /** Shared tasks plus the caller's own, never anyone else's (spec 0014, AC-14, AC-18). */
  todos: TodoView[]
  /** The budget lives on `trip`; expenses and payments are group level, the same for every member (spec 0015, AC-23). */
  money: MoneyView
  rev: number
}

export interface SyncResponse {
  /** The full trips list, as GET /api/trips returns it. */
  trips: TripCard[]
  changed: SyncedTrip[]
  /** Ids the phone sent in `have` that you no longer belong to (removed, left, or deleted). */
  gone: string[]
}
