/**
 * The shared itinerary (spec 0024). The owner keeps a draft (hides and the costs
 * switch), publishes a frozen copy, and turns it off. Visitors read the copy by
 * its address and never reach live trip data.
 */
import { isDeepStrictEqual } from 'node:util'
import {
  SHARE_SLUG,
  type PublicItinerary,
  type PublicShare,
  type PutShareInput,
  type ShareView,
  type SharedItineraryDoc,
  type TripDoc,
} from '../../shared/schema/index.js'
import { bookings, items, sharedItineraries } from '../collections.js'
import { ApiError } from '../errors.js'
import { requireTripMember } from '../membership.js'
import { toPublicItinerary } from '../public/itinerary.js'
import { newShareSlug } from '../tokens.js'
import { revOf } from '../trips/rev.js'

const now = () => new Date().toISOString()

/** A new draft: nothing hidden, costs off, not published. */
function draftOf(tripId: string): SharedItineraryDoc {
  return {
    _id: tripId,
    tripId,
    slug: null,
    publishedAt: null,
    publishedBy: null,
    publishedRev: null,
    hiddenItemIds: [],
    hiddenBookingIds: [],
    showCosts: false,
    snapshot: null,
  }
}

/** The number of entries across every day of a snapshot. */
export function entryCountOf(snapshot: PublicItinerary): number {
  return snapshot.days.reduce((n, d) => n + d.entries.length, 0)
}

/** Owner only (403 for an editor or a stranger, 404 for no trip). */
async function requireOwner(userId: string, tripId: string): Promise<TripDoc> {
  return requireTripMember(userId, tripId, { role: 'owner' })
}

async function viewOf(trip: TripDoc, record: SharedItineraryDoc): Promise<ShareView> {
  const [tripItems, tripBookings] = await Promise.all([
    items.find({ tripId: trip._id }).toArray(),
    bookings.find({ tripId: trip._id }).toArray(),
  ])
  const preview = toPublicItinerary(trip, tripItems, tripBookings, record)
  const published = record.slug !== null && record.snapshot !== null
  return {
    state: published ? 'published' : 'draft',
    slug: published ? record.slug : null,
    publishedAt: published ? record.publishedAt : null,
    hiddenItemIds: record.hiddenItemIds,
    hiddenBookingIds: record.hiddenBookingIds,
    showCosts: record.showCosts,
    // Compared with what is stored, so a changed hide or cost switch counts too, not only a plan edit.
    changedSincePublish: published && !isDeepStrictEqual(record.snapshot, preview),
    entryCount: entryCountOf(preview),
    preview,
  }
}

export async function getShare(tripId: string, userId: string): Promise<ShareView> {
  const trip = await requireOwner(userId, tripId)
  const record = (await sharedItineraries.findOne({ _id: tripId })) ?? draftOf(tripId)
  return viewOf(trip, record)
}

/** Saves the draft choices. Ids that are not in this trip are dropped (AC-2). */
export async function saveShare(tripId: string, userId: string, input: PutShareInput): Promise<ShareView> {
  const trip = await requireOwner(userId, tripId)
  const [itemIds, bookingIds] = await Promise.all([
    items.find({ tripId }, { projection: { _id: 1 } }).toArray(),
    bookings.find({ tripId }, { projection: { _id: 1 } }).toArray(),
  ])
  const knownItems = new Set(itemIds.map((i) => i._id))
  const knownBookings = new Set(bookingIds.map((b) => b._id))
  const record = await sharedItineraries.findOneAndUpdate(
    { _id: tripId },
    {
      $set: {
        hiddenItemIds: [...new Set(input.hiddenItemIds)].filter((id) => knownItems.has(id)),
        hiddenBookingIds: [...new Set(input.hiddenBookingIds)].filter((id) => knownBookings.has(id)),
        showCosts: input.showCosts,
      },
      $setOnInsert: { tripId, slug: null, publishedAt: null, publishedBy: null, publishedRev: null, snapshot: null },
    },
    { upsert: true, returnDocument: 'after' },
  )
  return viewOf(trip, record!)
}

/**
 * Publish, and Update when already published. The first publish makes the address;
 * an Update keeps it. Safe to repeat and to race: the record is keyed by the trip,
 * and the address is only ever set while it is empty.
 */
export async function publishShare(tripId: string, userId: string): Promise<ShareView> {
  const trip = await requireOwner(userId, tripId)
  await sharedItineraries.updateOne({ _id: tripId }, { $setOnInsert: draftOf(tripId) }, { upsert: true })
  const record = (await sharedItineraries.findOne({ _id: tripId }))!

  const [tripItems, tripBookings] = await Promise.all([
    items.find({ tripId }).toArray(),
    bookings.find({ tripId }).toArray(),
  ])
  const snapshot = toPublicItinerary(trip, tripItems, tripBookings, record)
  if (entryCountOf(snapshot) === 0) throw new ApiError('conflict', 'Nothing to share yet')

  // Only while there is no address yet, so two racing publishes end with one address.
  await sharedItineraries.updateOne({ _id: tripId, slug: null }, { $set: { slug: newShareSlug() } })
  const saved = await sharedItineraries.findOneAndUpdate(
    { _id: tripId },
    { $set: { snapshot, publishedAt: now(), publishedBy: userId, publishedRev: revOf(trip) } },
    { returnDocument: 'after' },
  )
  return viewOf(trip, saved!)
}

/** Turns the link off: the address, the copy and the date go. The hide choices stay. */
export async function unpublishShare(tripId: string, userId: string): Promise<ShareView> {
  const trip = await requireOwner(userId, tripId)
  const record = await sharedItineraries.findOneAndUpdate(
    { _id: tripId },
    { $set: { slug: null, snapshot: null, publishedAt: null, publishedRev: null, publishedBy: null } },
    { returnDocument: 'after' },
  )
  return viewOf(trip, record ?? draftOf(tripId))
}

/** The one public read: a single lookup by address. Every miss is the same 404 (AC-17). */
export async function getPublicShare(slug: string): Promise<PublicShare> {
  const notShared = () => new ApiError('not_found', 'This itinerary is not shared')
  if (!SHARE_SLUG.test(slug)) throw notShared()
  const record = await sharedItineraries.findOne({ slug }, { projection: { snapshot: 1, publishedAt: 1 } })
  if (!record?.snapshot || !record.publishedAt) throw notShared()
  return { snapshot: record.snapshot, publishedAt: record.publishedAt }
}
