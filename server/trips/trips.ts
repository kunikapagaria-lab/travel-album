import { MongoServerError } from 'mongodb'
import type { CreateTripInput, PatchTripInput, SetStageInput, TripCard, TripView } from '../../shared/schema/index.js'
import { DATE_MODE_REQUIRED, tripDatesProblem, type TripDoc } from '../../shared/schema/index.js'
import { trips, userIdFilter, users } from '../collections.js'
import { countAffectedItems, newTripDoc, toTripCard, toTripView, type Profiles } from '../domain/trip-view.js'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import { ApiError } from '../errors.js'
import {
  getInvitePreview,
  joinByInvite,
  listMyTrips,
  removeMember,
  requireTripMember,
  tripScope,
} from '../membership.js'
import { tripHasCosts } from '../items/items.js'
import { checkPickPlace, defaultCoverPhoto, resolveCoverPhoto } from '../photos/place-photos.js'
import { newInviteToken } from '../tokens.js'
import { bestEffort } from '../storage/index.js'
import { deleteTripCascade } from './cascade.js'
import { assertDatesFree, assertJoinFree } from './overlap.js'
import { rescheduleForNewDates } from './reschedule.js'
import { REV_BUMP } from './rev.js'

/**
 * Trips and companions (spec 0005). Every rule about who may do what goes
 * through server/membership.ts; this module adds the create and patch logic
 * and shapes the responses.
 */

const nowIso = () => new Date().toISOString()

async function profilesFor(userIds: readonly string[]): Promise<Profiles> {
  const found = await users.find(userIdFilter([...new Set(userIds)])).toArray()
  return new Map(
    found.map((u) => [
      u._id.toHexString(),
      { name: u.name ?? 'Unknown member', email: u.email ?? null, image: u.image ?? null },
    ]),
  )
}

export async function viewOf(trip: TripDoc, viewerId: string): Promise<TripView> {
  return toTripView(trip, await profilesFor(trip.members.map((m) => m.userId)), viewerId)
}

/** Every trip you are in, with the first 4 members' names (AC-1). */
export async function listTripCards(userId: string): Promise<TripCard[]> {
  return cardsOf(await listMyTrips(userId))
}

/** Cards for trips already read (the sync reuses the documents it took the revisions from). */
export async function cardsOf(list: TripDoc[]): Promise<TripCard[]> {
  const profiles = await profilesFor(list.flatMap((t) => t.members.slice(0, 4).map((m) => m.userId)))
  const now = new Date()
  return list.map((t) => toTripCard(t, profiles, now))
}

/** Reads the trip again after a write; gone means someone deleted it meanwhile. */
async function reload(tripId: string): Promise<TripDoc> {
  const trip = await trips.findOne({ _id: tripId })
  if (!trip) throw new ApiError('not_found', TRIP_NOT_FOUND)
  return trip
}

/**
 * Creates a trip, safe to retry (AC-3): the same device made ID twice makes
 * one trip, and the repeat gets it back. An ID that belongs to a trip you are
 * not in is a conflict.
 */
export async function createTrip(
  userId: string,
  input: CreateTripInput,
): Promise<{ trip: TripDoc; created: boolean; coverPhotoDropped: boolean }> {
  const replay = (existing: TripDoc) => {
    if (!existing.members.some((m) => m.userId === userId))
      throw new ApiError('conflict', 'That trip ID is already taken')
    return { trip: existing, created: false, coverPhotoDropped: false }
  }
  const existing = await trips.findOne({ _id: input.id })
  if (existing) return replay(existing)
  // One person, one trip at a time (a trip may start on the day another ends).
  await assertDatesFree(userId, [userId], input.startDay, input.endDay, null)

  // Spec 0008: a photo problem never loses a trip someone just typed in (fail soft).
  let coverPhoto = null
  if (input.coverPhoto) {
    checkPickPlace(input.coverPhoto, input.destinations)
    coverPhoto = await resolveCoverPhoto(input.coverPhoto)
  } else {
    // No photo picked: the top photo of the first destination that has one, so a cover is a place by default.
    coverPhoto = await defaultCoverPhoto(input.destinations)
  }
  const doc = newTripDoc(input, userId, newInviteToken(), nowIso(), coverPhoto)
  try {
    await trips.insertOne(doc)
    return { trip: doc, created: true, coverPhotoDropped: !!input.coverPhoto && !coverPhoto }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await trips.findOne({ _id: input.id })
      if (again) return replay(again)
    }
    throw e
  }
}

/**
 * Changes only the fields sent (AC-5). A date change that would move or drop
 * scheduled items needs `dateMode`; without it this answers 409 with the
 * affected count (AC-6).
 */
export async function patchTrip(tripId: string, userId: string, input: PatchTripInput): Promise<TripDoc> {
  const trip = await requireTripMember(userId, tripId)
  const { dateMode, startDay, endDay, coverPhoto: pick, ...fields } = input
  const newStart = startDay ?? trip.startDay
  const newEnd = endDay ?? trip.endDay
  const datesChanged = newStart !== trip.startDay || newEnd !== trip.endDay

  if (datesChanged) {
    const problem = tripDatesProblem(newStart, newEnd)
    if (problem) throw new ApiError('validation_error', problem, { endDay: problem })
    // The new dates must suit everyone in the trip, not only the person who changed them.
    await assertDatesFree(
      userId,
      trip.members.map((m) => m.userId),
      newStart,
      newEnd,
      tripId,
    )
    const scheduled = await tripScope(userId, trip)
      .find('items', { startDay: { $ne: null } })
      .project<{
        _id: string
        startDay: string | null
        endDay: string | null
        startAt: string | null
        endAt: string | null
      }>({
        startDay: 1,
        endDay: 1,
        startAt: 1,
        endAt: 1,
      })
      .toArray()
    const affected = countAffectedItems(trip, scheduled, newStart, newEnd)
    if (affected > 0 && !dateMode) {
      throw new ApiError('conflict', 'Choose whether planned items move with the new dates', {
        dateMode: DATE_MODE_REQUIRED,
        affected: String(affected),
      })
    }
  }

  if (fields.currency && fields.currency !== trip.currency && (await tripHasCosts(trip, userId))) {
    const msg = 'The currency is locked once a cost is entered'
    throw new ApiError('conflict', msg, { currency: msg })
  }

  const set: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
  // Spec 0008: any member may set or clear the group's place photo (AC-13).
  if (pick === null) set.coverPhoto = null
  else if (pick) {
    checkPickPlace(pick, fields.destinations ?? trip.destinations)
    const photo = await resolveCoverPhoto(pick)
    if (!photo) {
      throw new ApiError('validation_error', "That photo isn't available anymore. Pick another.", {
        coverPhoto: 'Unavailable',
      })
    }
    set.coverPhoto = photo
  } else if (fields.destinations) {
    // The places changed and nobody picked a photo: keep the cover only while it is still one of the places, else use
    // the top photo of the first place that has one. A photo problem never fails the save (fail soft, as on create).
    const stale = trip.coverPhoto && !fields.destinations.includes(trip.coverPhoto.place)
    if (!trip.coverPhoto || stale) set.coverPhoto = await defaultCoverPhoto(fields.destinations)
  }
  if (Object.keys(set).length > 0) {
    // A date change bumps the revision once, in the reschedule below, after the items have moved (AC-13).
    await trips.updateOne(
      { _id: tripId },
      { $set: { ...set, updatedAt: nowIso(), updatedBy: userId }, ...(datesChanged ? {} : REV_BUMP) },
    )
  }
  // Always through the reschedule module, so day details outside the new dates are dropped too.
  if (datesChanged) await rescheduleForNewDates(tripId, newStart, newEnd, dateMode ?? 'trim', userId)
  return reload(tripId)
}

/**
 * Starts or ends a trip by hand, or goes back to its dates (spec 0010, AC-2).
 * Any member. A plain set, so repeating it is safe.
 */
export async function setStage(tripId: string, userId: string, input: SetStageInput): Promise<TripDoc> {
  await requireTripMember(userId, tripId)
  await trips.updateOne(
    { _id: tripId },
    { $set: { stageOverride: input.stageOverride, updatedAt: nowIso(), updatedBy: userId }, ...REV_BUMP },
  )
  return reload(tripId)
}

/** Owner only. The old link stops working at once (AC-7). */
export async function resetInvite(tripId: string, userId: string): Promise<string> {
  await requireTripMember(userId, tripId, { role: 'owner' })
  const inviteToken = newInviteToken()
  await trips.updateOne({ _id: tripId }, { $set: { inviteToken, updatedAt: nowIso(), updatedBy: userId }, ...REV_BUMP })
  return inviteToken
}

/** Owner removes someone else (AC-10): 404 if they are not in the trip, 409 for the owner. */
export async function removeFromTrip(tripId: string, ownerId: string, targetId: string): Promise<TripDoc> {
  const trip = await requireTripMember(ownerId, tripId, { role: 'owner' })
  const target = trip.members.find((m) => m.userId === targetId)
  if (!target) throw new ApiError('not_found', 'That person is not in this trip')
  if (target.role === 'owner') throw new ApiError('conflict', 'The owner cannot be removed. Hand over ownership first')
  await removeMember(tripId, targetId, ownerId)
  return reload(tripId)
}

/** Owner only: deletes the trip and everything in it (AC-12). */
export async function deleteTrip(tripId: string, userId: string): Promise<void> {
  await requireTripMember(userId, tripId, { role: 'owner' })
  const { r2Prefix } = await deleteTripCascade(tripId)
  // Every stored file under the trip, confirmed or not, best effort and safe to repeat (spec 0007, AC-10).
  await bestEffort(`trip ${tripId}`, (s) => s.deletePrefix(r2Prefix))
}

export { getInvitePreview }

/**
 * Joins through an invite link as an editor (AC-9). Someone already in the
 * trip just gets its id back, including when two of their own joins race.
 */
export async function joinTrip(userId: string, token: string): Promise<string> {
  const target = await trips.findOne(
    { inviteToken: token },
    { projection: { name: 1, startDay: 1, endDay: 1, members: 1 } },
  )
  // Already in the trip: nothing to check, the join below just hands the id back.
  if (target && !target.members.some((m) => m.userId === userId)) await assertJoinFree(userId, target)
  try {
    return (await joinByInvite(userId, token))._id
  } catch (e) {
    if (e instanceof ApiError && e.code === 'conflict') {
      const trip = await trips.findOne({ inviteToken: token }, { projection: { members: 1 } })
      if (trip?.members.some((m) => m.userId === userId)) return trip._id
    }
    throw e
  }
}
