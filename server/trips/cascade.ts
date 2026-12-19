import { tripPrefix } from '../../shared/schema/index.js'
import {
  bookings,
  collection,
  notificationReads,
  reminderSettings,
  trips,
  tripScopedCollections,
} from '../collections.js'
import { mongoClient } from '../db.js'
import { removeLeaverPacking } from '../packing/packing.js'
import { removeLeaverTodos } from '../todos/todos.js'
import { unmuteForLeaver } from '../reminders/settings.js'
import { bumpRev } from './rev.js'

/**
 * Deletes a trip and every record in every trip scoped collection in one
 * transaction (MongoDB will not cascade for you). Returns the R2 prefix: the
 * caller then deletes every object under it, confirmed uploads and unconfirmed
 * ones alike (best effort, safe to retry). Call only after the owner check.
 */
export async function deleteTripCascade(tripId: string): Promise<{ r2Prefix: string }> {
  const session = mongoClient.startSession()
  try {
    await session.withTransaction(async () => {
      for (const { name } of tripScopedCollections) {
        await collection(name).deleteMany({ tripId }, { session })
      }
      // Nobody keeps a deleted trip on their muted list (spec 0012, AC-14). Read records went with the loop above.
      await reminderSettings.updateMany({ mutedTripIds: tripId }, { $pull: { mutedTripIds: tripId } }, { session })
      await trips.deleteOne({ _id: tripId }, { session })
    })
  } finally {
    await session.endSession()
  }
  return { r2Prefix: tripPrefix(tripId) }
}

/**
 * Cleans up after a member leaves or is removed (spec 0002): drops them from
 * booking travellers, and a booking left with nobody gets all current members.
 * Packing (spec 0013): their private items go and they are cleared as assignee
 * on shared items. To dos (spec 0014) the same. Records they created stay.
 */
export async function removeMemberCleanup(tripId: string, userId: string): Promise<void> {
  // Their read records for the trip go, and it comes off their muted list (spec 0012, AC-14).
  await Promise.all([notificationReads.deleteMany({ ownerId: userId, tripId }), unmuteForLeaver(userId, tripId)])
  const packingChanged = await removeLeaverPacking(tripId, userId)
  const todosChanged = await removeLeaverTodos(tripId, userId)
  const pulled = await bookings.updateMany({ tripId, travellerIds: userId }, { $pull: { travellerIds: userId } })
  const trip = await trips.findOne({ _id: tripId }, { projection: { members: 1 } })
  if (!trip) return
  const refilled = await bookings.updateMany(
    { tripId, travellerIds: { $size: 0 } },
    { $set: { travellerIds: trip.members.map((m) => m.userId) } },
  )
  // The member change already bumped the revision; bookings changed after it, so bump again (spec 0011, AC-13).
  if (packingChanged || todosChanged || pulled.modifiedCount + refilled.modifiedCount > 0) await bumpRev(tripId)
}
