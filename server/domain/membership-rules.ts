import type { MemberRole, TripDoc } from '../../shared/schema/index.js'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import { ApiError } from '../errors.js'

/**
 * The membership rule (spec 0002), without the database read:
 * no trip is 404, not a member is 403, owner only actions by an editor are 403.
 */
export function assertMember(
  trip: TripDoc | null,
  userId: string,
  opts: { role?: MemberRole } = {},
): TripDoc {
  if (!trip) throw new ApiError('not_found', TRIP_NOT_FOUND)
  const member = trip.members.find((m) => m.userId === userId)
  if (!member) throw new ApiError('forbidden', 'You are not a member of this trip')
  if (opts.role === 'owner' && member.role !== 'owner') {
    throw new ApiError('forbidden', 'Only the trip owner can do this')
  }
  return trip
}

/** Filter that limits a personal collection to shared records plus the user's own private ones. */
export function personalFilter(userId: string) {
  return { ownerId: { $in: [null, userId] } }
}

/** A personal record may only be written as shared (null) or as the user's own. */
export function assertOwnerAllowed(ownerId: unknown, userId: string): void {
  if (ownerId !== undefined && ownerId !== null && ownerId !== userId) {
    throw new ApiError('forbidden', "You cannot write another member's private record")
  }
}
