import { attachmentDoc, attachmentPrivacy } from './attachment.js'
import { bookingDoc, bookingPrivacy } from './booking.js'
import { contactDoc, contactPrivacy } from './contact.js'
import { expenseDoc, expensePrivacy } from './expense.js'
import { itemDoc, itemPrivacy } from './item.js'
import { packingItemDoc, packingItemPrivacy } from './packing.js'
import { notificationDoc, notificationPrivacy } from './reminder-settings.js'
import { settlementDoc, settlementPrivacy } from './settlement.js'
import { sharedItineraryDoc, sharedItineraryPrivacy } from './shared-itinerary.js'
import { todoDoc, todoPrivacy } from './todos.js'
import { tripDoc, tripPrivacy } from './trip.js'

export * from './album-photo.js'
export * from './attachment.js'
export * from './booking.js'
export * from './booking-api.js'
export * from './contact.js'
export * from './contact-api.js'
export * from './expense.js'
export * from './item.js'
export * from './item-api.js'
export * from './packing.js'
export * from './packing-api.js'
export * from './money-api.js'
export * from './photo.js'
export * from './reminder-settings.js'
export * from './settlement.js'
export * from './shared-itinerary.js'
export * from './span.js'
export * from './sync-api.js'
export * from './todos.js'
export * from './todos-api.js'
export * from './trip.js'
export * from './travel.js'
export * from './trip-api.js'

/**
 * Every Release 1 collection with its document schema and privacy map.
 * `tripScoped` collections are deleted with their trip; `personal` ones hold
 * records that can be private to their ownerId (spec 0002).
 *
 * Later releases add their collections here, with the core shapes fixed in
 * spec 0002 (none of them changes a Release 1 field):
 * - packingItems (R4, built in spec 0013): tripId, ownerId?, text, section?, assigneeId?, packed, packedBy?, sortKey. Trip scoped, personal.
 * - todos (R4, built in spec 0014): tripId, ownerId?, text, assigneeId?, done, doneBy?, sortKey. Trip scoped, personal. No notes or due day.
 * - packingTemplates: dropped (spec 0013). Never created.
 * - expenses (R5, built in spec 0015): tripId, title, amount, category, paidBy, day, notes, splitMode, shares[]. Trip scoped.
 * - settlements (R5, built in spec 0015): tripId, fromUserId, toUserId, amount, settledAt. Trip scoped.
 * - sharedItineraries (R7, built in spec 0024): one record per trip, `_id` is the trip id. Trip scoped.
 * - notifications (R3, built in spec 0012 as read records): ownerId, tripId, type, data, dedupeKey, createdAt, readAt. Trip scoped, personal.
 * - reminderSettings (R3, spec 0012): one document per person, _id = userId. Not trip scoped; cleaned up by the trip cascade.
 * Album photos (spec 0022): albumPhotos and photoUsage, owner only and never trip scoped, so they are not listed here and a trip delete never reaches them. On the device (R6, Dexie): the working copy of photos and albums.
 */
export const COLLECTIONS = {
  trips: { schema: tripDoc, privacy: tripPrivacy, tripScoped: false, personal: false },
  items: { schema: itemDoc, privacy: itemPrivacy, tripScoped: true, personal: false },
  bookings: { schema: bookingDoc, privacy: bookingPrivacy, tripScoped: true, personal: false },
  attachments: { schema: attachmentDoc, privacy: attachmentPrivacy, tripScoped: true, personal: false },
  contacts: { schema: contactDoc, privacy: contactPrivacy, tripScoped: true, personal: false },
  notifications: { schema: notificationDoc, privacy: notificationPrivacy, tripScoped: true, personal: true },
  packingItems: { schema: packingItemDoc, privacy: packingItemPrivacy, tripScoped: true, personal: true },
  todos: { schema: todoDoc, privacy: todoPrivacy, tripScoped: true, personal: true },
  expenses: { schema: expenseDoc, privacy: expensePrivacy, tripScoped: true, personal: false },
  settlements: { schema: settlementDoc, privacy: settlementPrivacy, tripScoped: true, personal: false },
  sharedItineraries: { schema: sharedItineraryDoc, privacy: sharedItineraryPrivacy, tripScoped: true, personal: false },
} as const

export type CollectionName = keyof typeof COLLECTIONS
export type TripScopedName = {
  [K in CollectionName]: (typeof COLLECTIONS)[K]['tripScoped'] extends true ? K : never
}[CollectionName]
