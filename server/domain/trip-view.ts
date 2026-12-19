import { v7 as uuidv7 } from 'uuid'
import type { CoverPhoto } from '../../shared/schema/photo.js'
import {
  capitalizeFirst,
  type CreateTripInput,
  type MemberView,
  type TripCard,
  type TripView,
} from '../../shared/schema/trip-api.js'
import { DEFAULT_CATEGORIES, tripDoc, type TripDoc } from '../../shared/schema/trip.js'
import { tripStage } from '../../shared/time.js'
import { ApiError } from '../errors.js'
import { planReschedule } from './reschedule-plan.js'

/**
 * Pure trip logic for spec 0005: no database. The routes in server/routes/
 * call these through server/trips/trips.ts.
 */

/** A new trip with you as owner, the default categories, INR and a fresh invite link (AC-2). */
export function newTripDoc(
  input: CreateTripInput,
  userId: string,
  inviteToken: string,
  now: string,
  coverPhoto: CoverPhoto | null = null,
): TripDoc {
  const doc: TripDoc = {
    _id: input.id,
    name: input.name,
    destinations: input.destinations,
    startDay: input.startDay,
    endDay: input.endDay,
    currency: input.currency ?? 'INR',
    cover: input.cover,
    coverPhoto,
    members: [{ userId, role: 'owner', joinedAt: now }],
    formerMembers: [],
    inviteToken,
    days: {},
    categories: DEFAULT_CATEGORIES.map((c) => ({ id: uuidv7(), name: c.name, icon: c.icon })),
    stageOverride: null,
    rev: 1,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  }
  const checked = tripDoc.safeParse(doc)
  if (!checked.success) {
    throw new ApiError('validation_error', checked.error.issues[0]?.message ?? 'The trip is not valid')
  }
  return checked.data
}

/** Names and pictures by user ID, for the views. */
export type Profiles = ReadonlyMap<string, { name: string; email: string | null; image: string | null }>

export function toTripCard(trip: TripDoc, profiles: Profiles, now: Date = new Date()): TripCard {
  return {
    id: trip._id,
    name: capitalizeFirst(trip.name),
    destinations: trip.destinations,
    startDay: trip.startDay,
    endDay: trip.endDay,
    cover: trip.cover,
    coverPhoto: trip.coverPhoto ?? null,
    stage: tripStage(trip, now),
    memberCount: trip.members.length,
    members: trip.members.slice(0, 4).map((m) => {
      const p = profiles.get(m.userId)
      return { userId: m.userId, name: p?.name ?? 'Unknown member', image: p?.image ?? null }
    }),
  }
}

export function toTripView(trip: TripDoc, profiles: Profiles, viewerId: string, now: Date = new Date()): TripView {
  const members: MemberView[] = trip.members.map((m) => {
    const p = profiles.get(m.userId)
    return {
      userId: m.userId,
      name: p?.name ?? 'Unknown member',
      email: p?.email ?? null,
      image: p?.image ?? null,
      role: m.role,
    }
  })
  const me = trip.members.find((m) => m.userId === viewerId)
  if (!me) throw new ApiError('forbidden', 'You are not a member of this trip')
  return {
    id: trip._id,
    name: capitalizeFirst(trip.name),
    destinations: trip.destinations,
    startDay: trip.startDay,
    endDay: trip.endDay,
    cover: trip.cover,
    coverPhoto: trip.coverPhoto ?? null,
    currency: trip.currency,
    categories: trip.categories,
    days: trip.days,
    inviteToken: trip.inviteToken,
    stageOverride: trip.stageOverride,
    stage: tripStage(trip, now),
    members,
    myRole: me.role,
    budget: trip.budget ?? null,
    updatedAt: trip.updatedAt,
  }
}

interface ScheduledItem {
  _id: string
  startDay: string | null
  endDay: string | null
  startAt: string | null
  endAt: string | null
}

/**
 * How many scheduled items a date change would move or drop, under either
 * choice (AC-6). Zero means save without asking. Throws a validation error
 * for an impossible range.
 */
export function countAffectedItems(
  trip: Pick<TripDoc, 'startDay' | 'endDay' | 'days'>,
  items: readonly ScheduledItem[],
  newStart: string,
  newEnd: string,
): number {
  const shift = planReschedule(trip, items, [], newStart, newEnd, 'shift')
  const trim = planReschedule(trip, items, [], newStart, newEnd, 'trim')
  return new Set([...shift.items, ...trim.items].map((p) => p._id)).size
}
