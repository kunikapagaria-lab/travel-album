import { MongoServerError } from 'mongodb'
import type { z } from 'zod'
import { LIMITS } from '../../shared/limits.js'
import { keyAtEnd, keysAtEnd, lastKeyOf } from '../../shared/packing-rules.js'
import {
  toPackingView,
  type bulkPackingInput,
  type createPackingInput,
  type PackingItemDoc,
  type PackingItemView,
  type PackingList,
  type patchPackingInput,
} from '../../shared/schema/index.js'
import { packingItems } from '../collections.js'
import { applyPackingPatch, newPackingDoc } from '../domain/packing.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bumpRev } from '../trips/rev.js'

/**
 * The packing lists (spec 0013). Every function checks membership first and
 * reaches items only through tripScope, so a personal item of another person,
 * or an id from another trip, is never found (AC-14). The shared list is open
 * to every member; a personal item only to its owner.
 */

const nowIso = () => new Date().toISOString()
const gone = () => new ApiError('not_found', 'Someone deleted this item')
const taken = () => new ApiError('conflict', 'That item ID is already taken')

/** The owner filter for a list: null is the shared list, the person's id is their own. */
const ownerOf = (list: PackingList, userId: string) => (list === 'shared' ? null : userId)

const byKey = (a: PackingItemDoc, b: PackingItemDoc) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)

const limitMessage = (list: PackingList) =>
  (list === 'shared' ? 'The shared list' : 'Your list') + ` already has ${LIMITS.packingItems} items`

type Scope = ReturnType<typeof tripScope>

/** Everything on one list, in key order. */
async function listOf(scope: Scope, list: PackingList, userId: string): Promise<PackingItemDoc[]> {
  const docs = await scope.find('packingItems', { ownerId: ownerOf(list, userId) }).toArray()
  return docs.sort(byKey)
}

/** The shared items plus your own (at most 300 of each), so no paging. */
export async function listPacking(tripId: string, userId: string): Promise<PackingItemView[]> {
  const trip = await requireTripMember(userId, tripId)
  const docs = await tripScope(userId, trip).find('packingItems').toArray()
  const former = new Map(trip.formerMembers.map((f) => [f.userId, f.name]))
  return docs.sort(byKey).map((d) => toPackingView(d, former))
}

/** An item that already exists under this id: the same one again (a retry or Undo), or a conflict. */
function replay(existing: PackingItemDoc, tripId: string, userId: string, list: PackingList): PackingItemView {
  const sameList = existing.ownerId === ownerOf(list, userId)
  if (existing.tripId !== tripId || !sameList) throw taken()
  return toPackingView(existing)
}

/** Creates an item, safe to repeat: the same id again returns it unchanged (also how Undo works). */
export async function createPacking(
  tripId: string,
  userId: string,
  input: z.output<typeof createPackingInput>,
): Promise<{ item: PackingItemView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const existing = await packingItems.findOne({ _id: input.id })
  if (existing) return { item: replay(existing, trip._id, userId, input.list), created: false }

  const onList = await listOf(scope, input.list, userId)
  if (onList.length >= LIMITS.packingItems) throw new ApiError('conflict', limitMessage(input.list))
  const doc = newPackingDoc(
    input,
    trip._id,
    userId,
    trip.members.map((m) => m.userId),
    onList.map((x) => x.section),
    keyAtEnd(lastKeyOf(onList)),
    nowIso(),
  )
  try {
    await scope.insertOne('packingItems', doc)
    await bumpRev(trip._id)
    return { item: toPackingView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await packingItems.findOne({ _id: input.id })
      if (again) return { item: replay(again, trip._id, userId, input.list), created: false }
    }
    throw e
  }
}

/**
 * Adds a pasted list in one go (AC-8): all or nothing against the limit. An id
 * that already exists in this list is returned as it is, so a retry adds nothing twice.
 */
export async function createPackingBulk(
  tripId: string,
  userId: string,
  input: z.output<typeof bulkPackingInput>,
): Promise<PackingItemView[]> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const ids = input.items.map((i) => i.id)
  if (new Set(ids).size !== ids.length) throw new ApiError('validation_error', 'The same item appears twice')

  const found = await packingItems.find({ _id: { $in: ids } }).toArray()
  const foundById = new Map(found.map((d) => [d._id, d]))
  const already = input.items.flatMap((i) => {
    const d = foundById.get(i.id)
    return d ? [replay(d, trip._id, userId, input.list)] : []
  })
  const fresh = input.items.filter((i) => !foundById.has(i.id))

  const onList = await listOf(scope, input.list, userId)
  const room = Math.max(0, LIMITS.packingItems - onList.length)
  if (fresh.length > room) {
    throw new ApiError(
      'conflict',
      `You can add ${room} more ${room === 1 ? 'item' : 'items'} to this list; your paste has ${fresh.length}`,
    )
  }
  if (fresh.length === 0) return already

  const memberIds = trip.members.map((m) => m.userId)
  const sections = onList.map((x) => x.section)
  const keys = keysAtEnd(lastKeyOf(onList), fresh.length)
  const now = nowIso()
  const docs = fresh.map((i, n) =>
    newPackingDoc(
      { id: i.id, list: input.list, text: i.text, section: input.section, assigneeId: null },
      trip._id,
      userId,
      memberIds,
      sections,
      keys[n]!,
      now,
    ),
  )
  // Built here from the session (tripId, owner), never from the request, so no scope check is skipped.
  await packingItems.insertMany(docs)
  await bumpRev(trip._id)
  return [...already, ...docs.map((d) => toPackingView(d))].sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
}

/** Changes only the fields sent (AC-19). 404 when it was deleted meanwhile, or is not yours. */
export async function patchPacking(
  tripId: string,
  itemId: string,
  userId: string,
  patch: z.output<typeof patchPackingInput>,
): Promise<PackingItemView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('packingItems', { _id: itemId })
  if (!old) throw gone()
  const list: PackingList = old.ownerId === null ? 'shared' : 'mine'
  const sections = patch.section === undefined ? [] : (await listOf(scope, list, userId)).map((x) => x.section)
  const doc = applyPackingPatch(
    old,
    patch,
    userId,
    trip.members.map((m) => m.userId),
    sections,
    nowIso(),
  )

  const set: Partial<PackingItemDoc> = { updatedAt: doc.updatedAt, updatedBy: userId }
  if (patch.text !== undefined) set.text = doc.text
  if (patch.section !== undefined) set.section = doc.section
  if (patch.assigneeId !== undefined) set.assigneeId = doc.assigneeId
  if (patch.packed !== undefined) {
    set.packed = doc.packed
    set.packedBy = doc.packedBy
  }
  const res = await scope.updateOne('packingItems', { _id: itemId }, { $set: set })
  if (res.matchedCount === 0) throw gone()
  await bumpRev(trip._id)
  return toPackingView(doc)
}

export async function deletePacking(tripId: string, itemId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const res = await tripScope(userId, trip).deleteOne('packingItems', { _id: itemId })
  if (res.deletedCount === 0) throw gone()
  await bumpRev(trip._id)
}

/** Unpacks every packed item of one list (AC-12). The shared list change is for the whole group. */
export async function untickPacking(tripId: string, userId: string, list: PackingList): Promise<{ changed: number }> {
  const trip = await requireTripMember(userId, tripId)
  const res = await packingItems.updateMany(
    // The owner comes from the session, so only the shared list or your own can match.
    { tripId: trip._id, ownerId: ownerOf(list, userId), packed: true },
    { $set: { packed: false, packedBy: null, updatedAt: nowIso(), updatedBy: userId } },
  )
  if (res.modifiedCount > 0) await bumpRev(trip._id)
  return { changed: res.modifiedCount }
}

/**
 * Cleans up after a member leaves or is removed (AC-15): their personal items
 * go, and they are cleared as assignee on shared items. Returns whether
 * anything changed, so the caller can bump the revision.
 */
export async function removeLeaverPacking(tripId: string, userId: string): Promise<boolean> {
  const deleted = await packingItems.deleteMany({ tripId, ownerId: userId })
  const cleared = await packingItems.updateMany(
    { tripId, ownerId: null, assigneeId: userId },
    { $set: { assigneeId: null, updatedAt: nowIso() } },
  )
  return deleted.deletedCount + cleared.modifiedCount > 0
}
