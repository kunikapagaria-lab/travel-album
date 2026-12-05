import type { SyncedTrip, SyncInput, SyncResponse, TripDoc } from '../../shared/schema/index.js'
import { listBookings } from '../bookings/bookings.js'
import { listContacts } from '../contacts/contacts.js'
import { ApiError } from '../errors.js'
import { listItems } from '../items/items.js'
import { listMoney } from '../money/money.js'
import { listPacking } from '../packing/packing.js'
import { listTodos } from '../todos/todos.js'
import { listMyTrips } from '../membership.js'
import { revOf } from '../trips/rev.js'
import { cardsOf, viewOf } from '../trips/trips.js'

/**
 * One refresh for every trip on the phone (spec 0011, AC-14, AC-15).
 *
 * Read order matters: each trip document (and its `rev`) is read first, then
 * its records. A write lands before its bump, so records read later are at
 * least as new as the `rev` handed back. Reading records first could pair a
 * new `rev` with old data, and the phone would never ask again.
 */
export async function syncTrips(userId: string, input: SyncInput): Promise<SyncResponse> {
  const mine = await listMyTrips(userId)
  const ids = new Set(mine.map((t) => t._id))

  const stale = mine.filter((t) => input.have[t._id] !== revOf(t))
  const changed = (await Promise.all(stale.map((t) => fullTrip(t, userId)))).filter((t): t is SyncedTrip => t !== null)

  return {
    trips: await cardsOf(mine),
    changed,
    gone: Object.keys(input.have).filter((id) => !ids.has(id)),
  }
}

/** Everything the phone saves for one trip, with the same per caller projection as the read endpoints. */
async function fullTrip(trip: TripDoc, userId: string): Promise<SyncedTrip | null> {
  try {
    const [view, items, bookings, contacts, packing, todos, money] = await Promise.all([
      viewOf(trip, userId),
      listItems(trip._id, userId),
      listBookings(trip._id, userId),
      listContacts(trip._id, userId),
      listPacking(trip._id, userId),
      listTodos(trip._id, userId),
      listMoney(trip._id, userId),
    ])
    return { trip: view, items, bookings, contacts, packing, todos, money, rev: revOf(trip) }
  } catch (e) {
    // Removed or deleted between the reads: leave it out now; the next sync lists it in `gone`.
    if (e instanceof ApiError && (e.code === 'forbidden' || e.code === 'not_found')) return null
    throw e
  }
}
