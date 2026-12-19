/**
 * The only access path to trip data (spec 0002):
 * requireTripMember gates every trip, tripScope adds the trip (and, for
 * personal collections, the owner rule) to every read and write.
 */
import {
  type ClientSession,
  type Document,
  type Filter,
  type OptionalUnlessRequiredId,
  type UpdateFilter,
} from 'mongodb'
import { LIMITS } from '../shared/limits.js'
import type { InvitePreview, MemberRole, TripDoc, TripScopedName } from '../shared/schema/index.js'
import { collection, trips, tripScopedCollections, userIdFilter, users, type DocsByCollection } from './collections.js'
import { assertMember, assertOwnerAllowed, personalFilter } from './domain/membership-rules.js'
import { ApiError } from './errors.js'
import { newInviteToken } from './tokens.js'
import { removeMemberCleanup } from './trips/cascade.js'
import { REV_BUMP } from './trips/rev.js'

const now = () => new Date().toISOString()

/** Returns the trip when the user is a member (with the role, if asked). 404 no trip, 403 not allowed. */
export async function requireTripMember(
  userId: string,
  tripId: string,
  opts: { role?: MemberRole } = {},
): Promise<TripDoc> {
  const trip = await trips.findOne({ _id: tripId })
  return assertMember(trip, userId, opts)
}

/** Trips the user belongs to, newest first. */
export async function listMyTrips(userId: string): Promise<TripDoc[]> {
  return trips.find({ 'members.userId': userId }).sort({ startDay: -1 }).toArray()
}

/**
 * Scoped access to a trip's records. Every filter gets `tripId`; personal
 * collections also get `ownerId ∈ {null, userId}`, and writes may not set
 * someone else's ownerId. Call only after requireTripMember.
 */
export function tripScope(userId: string, trip: Pick<TripDoc, '_id'>) {
  const isPersonal = (name: TripScopedName) => tripScopedCollections.find((c) => c.name === name)?.personal ?? false

  function scoped<N extends TripScopedName>(name: N, filter: Filter<DocsByCollection[N]> = {}) {
    const base: Document = { tripId: trip._id, ...(isPersonal(name) ? personalFilter(userId) : {}) }
    return { $and: [filter as Document, base] } as Filter<DocsByCollection[N]>
  }

  function checkUpdate<N extends TripScopedName>(name: N, update: UpdateFilter<DocsByCollection[N]>) {
    const set = (update as Document).$set as Document | undefined
    if (set && 'tripId' in set && set.tripId !== trip._id) {
      throw new ApiError('forbidden', 'A record cannot move to another trip')
    }
    if (isPersonal(name) && set && 'ownerId' in set) assertOwnerAllowed(set.ownerId, userId)
  }

  return {
    find<N extends TripScopedName>(name: N, filter?: Filter<DocsByCollection[N]>) {
      return collection(name).find(scoped(name, filter))
    },
    findOne<N extends TripScopedName>(name: N, filter?: Filter<DocsByCollection[N]>) {
      return collection(name).findOne(scoped(name, filter))
    },
    countDocuments<N extends TripScopedName>(name: N, filter?: Filter<DocsByCollection[N]>) {
      return collection(name).countDocuments(scoped(name, filter))
    },
    // async so a refused write is a rejected promise, like every database error
    async insertOne<N extends TripScopedName>(name: N, doc: DocsByCollection[N]) {
      if (doc.tripId !== trip._id) throw new ApiError('forbidden', 'Record belongs to another trip')
      if (isPersonal(name)) assertOwnerAllowed((doc as Document).ownerId, userId)
      return collection(name).insertOne(doc as OptionalUnlessRequiredId<DocsByCollection[N]>)
    },
    async updateOne<N extends TripScopedName>(
      name: N,
      filter: Filter<DocsByCollection[N]>,
      update: UpdateFilter<DocsByCollection[N]>,
    ) {
      checkUpdate(name, update)
      return collection(name).updateOne(scoped(name, filter), update)
    },
    deleteOne<N extends TripScopedName>(
      name: N,
      filter: Filter<DocsByCollection[N]>,
      options?: { session?: ClientSession },
    ) {
      return collection(name).deleteOne(scoped(name, filter), options)
    },
    deleteMany<N extends TripScopedName>(
      name: N,
      filter: Filter<DocsByCollection[N]>,
      options?: { session?: ClientSession },
    ) {
      return collection(name).deleteMany(scoped(name, filter), options)
    },
  }
}

export interface MemberProfile {
  userId: string
  name: string
  image: string | null
  email: string | null
  role: MemberRole | null
  former: boolean
}

/** Names and pictures for a trip's members (from Better Auth's user collection) and former members. */
export async function memberProfiles(trip: TripDoc): Promise<MemberProfile[]> {
  const found = await users.find(userIdFilter(trip.members.map((m) => m.userId))).toArray()
  const byId = new Map(found.map((u) => [u._id.toHexString(), u]))

  const current: MemberProfile[] = trip.members.map((m) => {
    const u = byId.get(m.userId)
    return {
      userId: m.userId,
      name: u?.name ?? 'Unknown member',
      image: u?.image ?? null,
      email: u?.email ?? null,
      role: m.role,
      former: false,
    }
  })
  const former: MemberProfile[] = trip.formerMembers.map((f) => ({
    userId: f.userId,
    name: f.name,
    image: null,
    email: null,
    role: null,
    former: true,
  }))
  return [...current, ...former]
}

async function displayName(userId: string): Promise<string> {
  const u = await users.findOne(userIdFilter([userId]))
  return u?.name ?? 'Former member'
}

/**
 * What someone holding an invite link sees before joining (spec 0005, AC-8):
 * public fields and a member count only. Public, so `viewerId` is null when
 * signed out; the trip id is returned only to someone already in the trip.
 */
export async function getInvitePreview(token: string, viewerId: string | null): Promise<InvitePreview> {
  const trip = await trips.findOne(
    { inviteToken: token },
    { projection: { name: 1, startDay: 1, endDay: 1, cover: 1, coverPhoto: 1, members: 1 } },
  )
  if (!trip) throw new ApiError('not_found', 'This invite link is not valid')
  const isMember = viewerId !== null && trip.members.some((m) => m.userId === viewerId)
  return {
    name: trip.name,
    startDay: trip.startDay,
    endDay: trip.endDay,
    cover: trip.cover,
    coverPhoto: trip.coverPhoto ?? null,
    memberCount: trip.members.length,
    full: trip.members.length >= LIMITS.members,
    memberTripId: isMember ? trip._id : null,
  }
}

/** Joins as editor in one conditional update, so racing joins never duplicate or overfill. */
export async function joinByInvite(userId: string, token: string): Promise<TripDoc> {
  const at = now()
  const result = await trips.findOneAndUpdate(
    {
      inviteToken: token,
      'members.userId': { $ne: userId },
      [`members.${LIMITS.members - 1}`]: { $exists: false },
    },
    {
      $push: { members: { userId, role: 'editor', joinedAt: at } },
      $pull: { formerMembers: { userId } },
      $set: { updatedAt: at, updatedBy: userId },
      ...REV_BUMP,
    },
    { returnDocument: 'after' },
  )
  if (result) return result

  const trip = await trips.findOne({ inviteToken: token })
  if (!trip) throw new ApiError('not_found', 'This invite link is not valid')
  if (trip.members.some((m) => m.userId === userId)) throw new ApiError('conflict', 'You are already in this trip')
  throw new ApiError('conflict', `This trip already has ${LIMITS.members} members`)
}

/** Owner removes an editor: moves them to formerMembers and resets the invite link, then cleans up. */
export async function removeMember(tripId: string, userId: string, byUserId: string): Promise<void> {
  await requireTripMember(byUserId, tripId, { role: 'owner' })
  const at = now()
  const name = await displayName(userId)
  const result = await trips.updateOne(
    { _id: tripId, members: { $elemMatch: { userId, role: 'editor' } } },
    {
      $pull: { members: { userId } },
      $push: { formerMembers: { userId, name, leftAt: at } },
      $set: { inviteToken: newInviteToken(), updatedAt: at, updatedBy: byUserId },
      ...REV_BUMP,
    },
  )
  if (result.matchedCount === 0) throw new ApiError('conflict', 'That person is not an editor of this trip')
  await removeMemberCleanup(tripId, userId)
}

/** An editor leaves. The owner must hand over ownership first. */
export async function leaveTrip(tripId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  if (trip.members.find((m) => m.userId === userId)?.role === 'owner') {
    throw new ApiError('conflict', 'Hand over ownership before you leave, or delete the trip')
  }
  const at = now()
  const name = await displayName(userId)
  const result = await trips.updateOne(
    { _id: tripId, members: { $elemMatch: { userId, role: 'editor' } } },
    {
      $pull: { members: { userId } },
      $push: { formerMembers: { userId, name, leftAt: at } },
      $set: { updatedAt: at, updatedBy: userId },
      ...REV_BUMP,
    },
  )
  if (result.matchedCount === 0) throw new ApiError('conflict', 'You are not an editor of this trip')
  await removeMemberCleanup(tripId, userId)
}

/** Owner hands over to another member in one update: exactly one owner at all times. */
export async function handOverOwnership(tripId: string, ownerId: string, toUserId: string): Promise<void> {
  // Role first, so an editor always gets 403 (spec 0005, AC-15), whatever they ask for.
  await requireTripMember(ownerId, tripId, { role: 'owner' })
  if (ownerId === toUserId) throw new ApiError('conflict', 'You are already the owner')
  const result = await trips.updateOne(
    { _id: tripId, members: { $elemMatch: { userId: ownerId, role: 'owner' } }, 'members.userId': toUserId },
    {
      $set: { 'members.$[old].role': 'editor', 'members.$[new].role': 'owner', updatedAt: now(), updatedBy: ownerId },
      ...REV_BUMP,
    },
    { arrayFilters: [{ 'old.userId': ownerId }, { 'new.userId': toUserId }] },
  )
  if (result.matchedCount === 0) throw new ApiError('conflict', 'That person is not a member of this trip')
}
