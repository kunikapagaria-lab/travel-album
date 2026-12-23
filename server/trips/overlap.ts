import {
  clashMessage,
  firstClash,
  GROUP_CLASH_MESSAGE,
  joinClashMessage,
  type NamedSpan,
} from '../../shared/trip-overlap.js'
import { trips } from '../collections.js'
import { ApiError } from '../errors.js'

/** The field name the app reads a date clash by (the same way it reads the shift or keep question). */
export const DATES_CLASH = 'clash'

/**
 * Trips of any of `userIds` (other than `exceptTripId`) that share a day with
 * the range. The query is wide on purpose (it also finds trips that only touch
 * at the ends); `firstClash` applies the real rule.
 */
async function othersInRange(
  userIds: readonly string[],
  startDay: string,
  endDay: string,
  exceptTripId: string | null,
): Promise<(NamedSpan & { memberIds: string[] })[]> {
  const found = await trips
    .find(
      {
        'members.userId': { $in: [...userIds] },
        startDay: { $lte: endDay },
        endDay: { $gte: startDay },
        ...(exceptTripId ? { _id: { $ne: exceptTripId } } : {}),
      },
      { projection: { name: 1, startDay: 1, endDay: 1, members: 1 } },
    )
    .toArray()
  return found.map((t) => ({
    name: t.name,
    startDay: t.startDay,
    endDay: t.endDay,
    memberIds: t.members.map((m) => m.userId),
  }))
}

function refuse(message: string): never {
  throw new ApiError('conflict', message, { dates: DATES_CLASH })
}

/**
 * A new trip, or new dates for one (owner and editors alike): every person in
 * the trip must be free on those days. When the trip in the way is yours it is
 * named; when it is someone else's it is not, because it is theirs to share.
 */
export async function assertDatesFree(
  actorId: string,
  memberIds: readonly string[],
  startDay: string,
  endDay: string,
  exceptTripId: string | null,
): Promise<void> {
  const others = await othersInRange(memberIds, startDay, endDay, exceptTripId)
  const mine = firstClash(
    { startDay, endDay },
    others.filter((o) => o.memberIds.includes(actorId)),
  )
  if (mine) refuse(clashMessage(mine))
  if (firstClash({ startDay, endDay }, others)) refuse(GROUP_CLASH_MESSAGE)
}

/** Joining by an invite link: the trip must not clash with your own trips. */
export async function assertJoinFree(
  userId: string,
  trip: { _id: string; name: string; startDay: string; endDay: string },
): Promise<void> {
  const others = await othersInRange([userId], trip.startDay, trip.endDay, trip._id)
  const clash = firstClash(trip, others)
  if (clash) refuse(joinClashMessage(trip.name, clash))
}
