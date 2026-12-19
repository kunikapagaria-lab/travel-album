import { z } from 'zod'
import { LIMITS } from '../limits.js'
import { moment, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import type { BookingType } from './booking.js'
import type { CoverPhoto } from './photo.js'
import type { TripDoc } from './trip.js'

/**
 * The shared itinerary (spec 0024, built on spec 0002). One record per trip.
 * The public page reads only `snapshot` and `publishedAt`, by `slug`.
 */

/** What the public page shows for one entry. Built only by `toPublicItinerary`. */
export type PublicEntry =
  | {
      kind: 'item'
      title: string
      category?: string
      startDay: string
      endDay?: string
      startAt?: string
      endAt?: string
      placeName?: string
      publicTip?: string
      estimatedCost?: string
    }
  | {
      kind: 'booking'
      type: BookingType
      startDay: string
      endDay?: string
      startAt?: string
      endAt?: string
      fromName?: string
      toName?: string
    }

export interface PublicItinerary {
  trip: {
    name: string
    destinations: string[]
    startDay: string
    endDay: string
    cover: TripDoc['cover']
    /** The shared place photo with its credit (public level). Never one of your own photos. */
    coverPhoto?: CoverPhoto
  }
  days: { day: string; title?: string; entries: PublicEntry[] }[]
  currency?: string
}

/** The base64url shape of a slug: 16 random bytes are 22 characters. */
export const SHARE_SLUG = /^[A-Za-z0-9_-]{22}$/

export const sharedItineraryDoc = z.object({
  /** The trip id, so there can only ever be one record per trip. */
  _id: uuid,
  tripId: uuid,
  slug: z.string().regex(SHARE_SLUG).nullable(),
  publishedAt: moment.nullable(),
  publishedBy: userId.nullable(),
  /** The trip's change counter when the snapshot was built (spec 0024). */
  publishedRev: z.number().int().min(0).nullable(),
  hiddenItemIds: z.array(uuid).max(LIMITS.items),
  hiddenBookingIds: z.array(uuid).max(LIMITS.bookings),
  showCosts: z.boolean(),
  snapshot: z.custom<PublicItinerary>().nullable(),
})
export type SharedItineraryDoc = z.infer<typeof sharedItineraryDoc>

export const sharedItineraryPrivacy = {
  _id: 'group',
  tripId: 'group',
  slug: 'group',
  publishedAt: 'public',
  publishedBy: 'group',
  publishedRev: 'group',
  hiddenItemIds: 'group',
  hiddenBookingIds: 'group',
  showCosts: 'group',
  snapshot: 'public',
} as const satisfies PrivacyMap<SharedItineraryDoc>

/** PUT /api/trips/:id/share: the owner's draft choices (spec 0024). */
export const putShareInput = z.object({
  hiddenItemIds: z.array(uuid).max(LIMITS.items),
  hiddenBookingIds: z.array(uuid).max(LIMITS.bookings),
  showCosts: z.boolean(),
})
export type PutShareInput = z.infer<typeof putShareInput>

/** What the owner's Share page gets back from every owner route. */
export interface ShareView {
  state: 'draft' | 'published'
  slug: string | null
  publishedAt: string | null
  hiddenItemIds: string[]
  hiddenBookingIds: string[]
  showCosts: boolean
  /** Published, and the plan or the choices no longer match the stored page. */
  changedSincePublish: boolean
  /** How many entries the page would show. Zero blocks Publish. */
  entryCount: number
  /** Exactly what Publish would store now. */
  preview: PublicItinerary
}

/** What a visitor gets for a live address. */
export interface PublicShare {
  snapshot: PublicItinerary
  publishedAt: string
}
