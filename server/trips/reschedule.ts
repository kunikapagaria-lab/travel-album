import { contacts, items, trips } from '../collections.js'
import { mongoClient } from '../db.js'
import { planReschedule, type RescheduleMode } from '../domain/reschedule-plan.js'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import { ApiError } from '../errors.js'
import { REV_BUMP } from './rev.js'

/**
 * Changes a trip's dates and applies the plan in one transaction (spec 0002, AC-6).
 * Call only after requireTripMember.
 */
export async function rescheduleForNewDates(
  tripId: string,
  newStartDay: string,
  newEndDay: string,
  mode: RescheduleMode,
  byUserId: string,
): Promise<{ movedToNotScheduled: number; itemsChanged: number }> {
  const session = mongoClient.startSession()
  try {
    let outcome = { movedToNotScheduled: 0, itemsChanged: 0 }
    await session.withTransaction(async () => {
      const trip = await trips.findOne({ _id: tripId }, { session })
      if (!trip) throw new ApiError('not_found', TRIP_NOT_FOUND)
      const tripItems = await items
        .find({ tripId }, { session, projection: { startDay: 1, endDay: 1, startAt: 1, endAt: 1 } })
        .toArray()
      const tripContacts = await contacts
        .find({ tripId, 'link.kind': 'day' }, { session, projection: { link: 1 } })
        .toArray()

      const plan = planReschedule(trip, tripItems, tripContacts, newStartDay, newEndDay, mode)
      const at = new Date().toISOString()

      // The revision goes up in the same transaction as the moved items and contacts (spec 0011, AC-13).
      await trips.updateOne(
        { _id: tripId },
        {
          $set: {
            startDay: plan.trip.startDay,
            endDay: plan.trip.endDay,
            days: plan.trip.days,
            updatedAt: at,
            updatedBy: byUserId,
          },
          ...REV_BUMP,
        },
        { session },
      )
      if (plan.items.length > 0) {
        await items.bulkWrite(
          plan.items.map((p) => ({
            updateOne: {
              filter: { _id: p._id, tripId },
              update: { $set: { ...p.set, updatedAt: at, updatedBy: byUserId } },
            },
          })),
          { session },
        )
      }
      if (plan.contacts.length > 0) {
        await contacts.bulkWrite(
          plan.contacts.map((p) => ({
            updateOne: {
              filter: { _id: p._id, tripId },
              update: { $set: { link: p.link, updatedAt: at, updatedBy: byUserId } },
            },
          })),
          { session },
        )
      }
      outcome = { movedToNotScheduled: plan.movedToNotScheduled, itemsChanged: plan.items.length }
    })
    return outcome
  } finally {
    await session.endSession()
  }
}
