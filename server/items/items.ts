import { MongoServerError } from 'mongodb'
import type { z } from 'zod'
import { LIMITS } from '../../shared/limits.js'
import type {
  createCategoryInput,
  createItemInput,
  DayDetailsInput,
  ItemDoc,
  ItemView,
  MoveItemInput,
  patchItemInput,
  SetDoneInput,
  TripDoc,
} from '../../shared/schema/index.js'
import { items, trips } from '../collections.js'
import { applyItemPatch, changedItemFields, keyAtEnd, moveKey, newItemDoc, toItemView } from '../domain/items.js'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import { ApiError } from '../errors.js'
import { mongoClient } from '../db.js'
import { unlinkContacts } from '../contacts/contacts.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bumpRev, REV_BUMP } from '../trips/rev.js'

/**
 * The day by day itinerary (spec 0006). Every function checks membership
 * first and touches items only through tripScope, so an item id from another
 * trip is never found (AC-13). Any current member may do all of this.
 */

const nowIso = () => new Date().toISOString()
const gone = () => new ApiError('not_found', 'Someone deleted this item')

/** The last sort key in a day (or in Not scheduled when `day` is null). */
async function lastKeyIn(
  scope: ReturnType<typeof tripScope>,
  day: string | null,
  exceptId?: string,
): Promise<string | null> {
  const filter = exceptId ? { startDay: day, _id: { $ne: exceptId } } : { startDay: day }
  const last = await scope
    .find('items', filter)
    .sort({ sortKey: -1 })
    .limit(1)
    .project<{ sortKey: string }>({ sortKey: 1 })
    .next()
  return last?.sortKey ?? null
}

/** Every item in the trip. Bounded by the 500 item limit, so no paging (spec 0006). */
export async function listItems(tripId: string, userId: string): Promise<ItemView[]> {
  const trip = await requireTripMember(userId, tripId)
  const docs = await tripScope(userId, trip).find('items').toArray()
  return docs.map(toItemView)
}

/**
 * Creates an item, safe to repeat (AC-16): the same id again in this trip
 * returns the existing item unchanged; an id used in another trip is a conflict.
 */
export async function createItem(
  tripId: string,
  userId: string,
  input: z.output<typeof createItemInput>,
): Promise<{ item: ItemView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const replay = (existing: ItemDoc) => {
    if (existing.tripId !== trip._id) throw new ApiError('conflict', 'That item ID is already taken')
    return { item: toItemView(existing), created: false }
  }
  const existing = await items.findOne({ _id: input.id })
  if (existing) return replay(existing)

  if ((await scope.countDocuments('items')) >= LIMITS.items) {
    throw new ApiError('conflict', `A trip can hold up to ${LIMITS.items} plan items. Delete some to add more`)
  }
  const day = input.startDay ?? null
  const doc = newItemDoc(input, trip, userId, nowIso(), keyAtEnd(await lastKeyIn(scope, day)))
  try {
    await scope.insertOne('items', doc)
    await bumpRev(trip._id)
    return { item: toItemView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await items.findOne({ _id: input.id })
      if (again) return replay(again)
    }
    throw e
  }
}

/** Changes only the fields sent (AC-4). 404 when a companion deleted it meanwhile (AC-14). */
export async function patchItem(
  tripId: string,
  itemId: string,
  userId: string,
  patch: z.output<typeof patchItemInput>,
): Promise<ItemView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('items', { _id: itemId })
  if (!old) throw gone()

  const { doc, needsNewKey } = applyItemPatch(old, patch, trip, userId, nowIso())
  if (needsNewKey) doc.sortKey = keyAtEnd(await lastKeyIn(scope, doc.startDay, itemId))
  const res = await scope.updateOne('items', { _id: itemId }, { $set: changedItemFields(old, doc) })
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toItemView(doc)
}

/**
 * Ticks or unticks an item for the group, or hands it back to the clock
 * (spec 0010, AC-9). A plain set, so repeating it is safe. 404 when gone (AC-19).
 */
export async function setItemDone(
  tripId: string,
  itemId: string,
  userId: string,
  input: SetDoneInput,
): Promise<ItemView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const stamp = { doneOverride: input.doneOverride, updatedAt: nowIso(), updatedBy: userId }
  const res = await scope.updateOne('items', { _id: itemId }, { $set: stamp })
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  const doc = await scope.findOne('items', { _id: itemId })
  if (!doc) throw gone()
  return toItemView(doc)
}

/** Deletes an item. Already gone is a 404 the app treats as done (AC-14). */
export async function deleteItem(tripId: string, itemId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const session = mongoClient.startSession()
  try {
    await session.withTransaction(async () => {
      const res = await scope.deleteOne('items', { _id: itemId }, { session })
      if (res.deletedCount === 0) throw gone()
      // Contacts linked to it stay, now unlinked (spec 0009, AC-12).
      await unlinkContacts(trip._id, 'item', itemId, session)
      await bumpRev(trip._id, session)
    })
  } finally {
    await session.endSession()
  }
}

/** Puts an untimed item between its new neighbours in the same day (AC-6). */
export async function moveItem(
  tripId: string,
  itemId: string,
  userId: string,
  input: MoveItemInput,
): Promise<ItemView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const moved = await scope.findOne('items', { _id: itemId })
  if (!moved) throw gone()
  if (moved.startAt !== null) {
    throw new ApiError('validation_error', 'Timed items follow their time. Change the time to move it')
  }
  const neighbour = async (id: string | null) => (id ? scope.findOne('items', { _id: id }) : null)
  const [before, after] = await Promise.all([neighbour(input.beforeId), neighbour(input.afterId)])
  // A neighbour that is gone counts as a changed neighbour: fall back to the end.
  const missing = (input.beforeId && !before) || (input.afterId && !after)
  const last = await lastKeyIn(scope, moved.startDay, itemId)
  const sortKey = missing ? keyAtEnd(last) : moveKey(moved, before, after, last)

  const res = await scope.updateOne(
    'items',
    { _id: itemId },
    { $set: { sortKey, updatedAt: nowIso(), updatedBy: userId } },
  )
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toItemView({ ...moved, sortKey })
}

/** Sets or clears a day's title and note (AC-8). Both empty removes the entry. */
export async function setDayDetails(
  tripId: string,
  day: string,
  userId: string,
  input: DayDetailsInput,
): Promise<TripDoc> {
  const trip = await requireTripMember(userId, tripId)
  if (day < trip.startDay || day > trip.endDay) {
    throw new ApiError('validation_error', 'That day is not in the trip')
  }
  const title = input.title?.trim() ?? ''
  const note = input.note?.trim() ? input.note : ''
  const stamp = { updatedAt: nowIso(), updatedBy: userId }
  const path = `days.${day}`
  if (!title && !note) {
    await trips.updateOne({ _id: tripId }, { $unset: { [path]: '' }, $set: stamp, ...REV_BUMP })
  } else {
    const entry = { ...(title ? { title } : {}), ...(note ? { note } : {}) }
    await trips.updateOne({ _id: tripId }, { $set: { [path]: entry, ...stamp }, ...REV_BUMP })
  }
  return reloadTrip(tripId)
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Adds an item category for the whole trip (AC-9). The same id again is a no op. */
export async function addCategory(
  tripId: string,
  userId: string,
  input: z.output<typeof createCategoryInput>,
): Promise<TripDoc> {
  const trip = await requireTripMember(userId, tripId)
  if (trip.categories.some((c) => c.id === input.id)) return trip
  if (trip.categories.some((c) => sameName(c.name, input.name))) {
    const msg = `There's already a ${input.name.trim()} category`
    throw new ApiError('conflict', msg, { name: msg })
  }
  const full = () =>
    new ApiError('conflict', `A trip can have up to ${LIMITS.categories} categories`, {
      name: `A trip can have up to ${LIMITS.categories} categories`,
    })
  if (trip.categories.length >= LIMITS.categories) throw full()
  const res = await trips.updateOne(
    // The index filter keeps the limit even when two people add at once.
    { _id: tripId, [`categories.${LIMITS.categories - 1}`]: { $exists: false } },
    {
      $push: { categories: { id: input.id, name: input.name, icon: input.icon } },
      $set: { updatedAt: nowIso(), updatedBy: userId },
      ...REV_BUMP,
    },
  )
  if (res.matchedCount === 0) throw full()
  return reloadTrip(tripId)
}

/** Has any item a rough cost, or any booking a price? Then the currency is locked (spec 0006 AC-10, spec 0007 AC-12). */
export async function tripHasCosts(trip: TripDoc, userId: string): Promise<boolean> {
  const scope = tripScope(userId, trip)
  const [items, bookings, expenses, settlements] = await Promise.all([
    scope.countDocuments('items', { estimatedCost: { $ne: null } }),
    scope.countDocuments('bookings', { price: { $ne: null } }),
    scope.countDocuments('expenses'),
    scope.countDocuments('settlements'),
  ])
  // A budget, an expense or a payment locks it too (spec 0015, AC-21).
  const hasBudget = Boolean(trip.budget && (trip.budget.total || Object.keys(trip.budget.byCategory).length > 0))
  return items + bookings + expenses + settlements > 0 || hasBudget
}

async function reloadTrip(tripId: string): Promise<TripDoc> {
  const trip = await trips.findOne({ _id: tripId })
  if (!trip) throw new ApiError('not_found', TRIP_NOT_FOUND)
  return trip
}
