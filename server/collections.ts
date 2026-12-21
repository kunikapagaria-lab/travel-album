import { ObjectId, type Collection, type Filter } from 'mongodb'
import {
  COLLECTIONS,
  type AlbumPhotoDoc,
  type AttachmentDoc,
  type BookingDoc,
  type ContactDoc,
  type ExpenseDoc,
  type ItemDoc,
  type NotificationDoc,
  type PhotoUsageDoc,
  type PackingItemDoc,
  type SharedItineraryDoc,
  type ReminderSettingsDoc,
  type SettlementDoc,
  type TodoDoc,
  type TripDoc,
  type TripScopedName,
} from '../shared/schema/index.js'
import { db } from './db.js'

/** A counter: `_id` is "user:<id>:<day>" or "all:<day>". */
export interface AiUsageDoc {
  _id: string
  count: number
  expiresAt: Date
}

/** Document type per collection name. */
export interface DocsByCollection {
  trips: TripDoc
  items: ItemDoc
  bookings: BookingDoc
  attachments: AttachmentDoc
  contacts: ContactDoc
  notifications: NotificationDoc
  packingItems: PackingItemDoc
  todos: TodoDoc
  expenses: ExpenseDoc
  settlements: SettlementDoc
  sharedItineraries: SharedItineraryDoc
  /** Not trip scoped: one document per person, `_id` is the user id (spec 0012). */
  reminderSettings: ReminderSettingsDoc
  /** Not trip scoped, owner only (spec 0022). Never reached from a trip view. */
  albumPhotos: AlbumPhotoDoc
  photoUsage: PhotoUsageDoc
  /** Itinerary reads used per person per day, and across everyone (spec 0026). Goes by itself after the day. */
  aiUsage: AiUsageDoc
}

/**
 * Every trip scoped collection, with whether it holds personal (ownerId) records.
 * Built from shared/schema COLLECTIONS, so a new trip scoped collection is
 * registered by declaring it there; deleteTripCascade walks this list.
 */
export const tripScopedCollections = (Object.keys(COLLECTIONS) as (keyof typeof COLLECTIONS)[])
  .filter((name): name is TripScopedName => COLLECTIONS[name].tripScoped)
  .map((name) => ({ name, personal: COLLECTIONS[name].personal as boolean }))

/** Raw handle for a collection. Personal collections must only be reached through tripScope (server/membership.ts). */
export function collection<N extends keyof DocsByCollection>(name: N): Collection<DocsByCollection[N]> {
  return db.collection<DocsByCollection[N]>(name)
}

export const trips = collection('trips')
export const items = collection('items')
export const bookings = collection('bookings')
export const attachments = collection('attachments')
export const contacts = collection('contacts')
export const packingItems = collection('packingItems')
export const todos = collection('todos')
export const expenses = collection('expenses')
export const settlements = collection('settlements')
/** Spec 0024. The public read goes by slug and never touches the other trip collections. */
export const sharedItineraries = collection('sharedItineraries')
/** Read records and settings are private to their owner: routes always filter by the session user (spec 0012). */
export const notificationReads = collection('notifications')
export const reminderSettings = collection('reminderSettings')
/** Album photo sync (spec 0022): every query filters by the session user. */
export const albumPhotos = collection('albumPhotos')
export const photoUsage = collection('photoUsage')
export const aiUsage = collection('aiUsage')

/**
 * Better Auth's user collection (read only here). The MongoDB adapter stores _id
 * as an ObjectId and hands the app its hex string as `user.id` (confirmed in #5),
 * so app records hold user IDs as hex strings (spec 0002).
 */
export interface AuthUser {
  _id: ObjectId
  name?: string
  email?: string
  image?: string | null
}
export const users = db.collection<AuthUser>('user')

/** Filter for `users` by app user IDs (hex strings). IDs that are not valid ObjectIds match nothing. */
export function userIdFilter(ids: readonly string[]): Filter<AuthUser> {
  return {
    _id: { $in: ids.filter((id) => ObjectId.isValid(id) && /^[0-9a-f]{24}$/i.test(id)).map((id) => new ObjectId(id)) },
  }
}
