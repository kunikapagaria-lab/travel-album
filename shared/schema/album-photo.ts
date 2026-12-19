import { z } from 'zod'
import { LIMITS } from '../limits.js'
import { CAPS, day, moment, requiredText, text, userId, uuid } from '../primitives.js'

/**
 * Album photo sync (spec 0022). One record per photo, owned by the person who
 * uploaded it. Never trip scoped and never in COLLECTIONS: deleting a trip must
 * not delete photos, and no trip view may reach them (AC-16, AC-17).
 */

/** The date taken as written in the photo, no time zone (spec 0016). */
const takenAt = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/, 'must be YYYY-MM-DDTHH:mm:ss')

export const albumPhotoState = z.enum(['pending', 'ready', 'deleted'])
export type AlbumPhotoState = z.infer<typeof albumPhotoState>

export const albumPhotoDoc = z.object({
  _id: uuid,
  userId,
  tripId: uuid,
  day: day.nullable(),
  itemId: uuid.nullable(),
  bookingId: uuid.nullable(),
  caption: text(CAPS.caption),
  favorite: z.boolean(),
  sortKey: z.number().finite(),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  takenAt: takenAt.nullable(),
  addedAt: moment,
  fileName: text(CAPS.fileName),
  fileSize: z.number().int().min(0),
  fileModified: z.number().int().min(0),
  fullBytes: z.number().int().min(0),
  thumbBytes: z.number().int().min(0),
  /** True for the one photo that is the album cover. Rows saved before cover sync have no value and count as false (spec 0022, AC-21). */
  isCover: z.boolean().optional(),
  state: albumPhotoState,
  /** True while the photo counts for the duplicate rule; removed by delete. */
  live: z.literal(true).optional(),
  updatedAt: moment,
  cursor: z.number().int().min(1),
})
export type AlbumPhotoDoc = z.infer<typeof albumPhotoDoc>

export const photoUsageDoc = z.object({
  _id: userId,
  bytes: z.number().int().min(0),
  cursor: z.number().int().min(0),
})
export type PhotoUsageDoc = z.infer<typeof photoUsageDoc>

/** What a phone sees of one record. Never carries the owner, the keys or a link. */
export interface AlbumPhotoView {
  id: string
  tripId: string
  day: string | null
  itemId: string | null
  bookingId: string | null
  caption: string
  favorite: boolean
  sortKey: number
  width: number
  height: number
  takenAt: string | null
  addedAt: string
  fileName: string
  fileSize: number
  fileModified: number
  fullBytes: number
  thumbBytes: number
  /** True for the photo that is this account's album cover for the trip (AC-21). */
  isCover: boolean
  state: AlbumPhotoState
  updatedAt: string
  cursor: number
}

export interface PhotoUsage {
  bytes: number
  cap: number
  warnAt: number
}

export interface SignedUpload {
  url: string
  headers: { 'content-type': string }
}

export interface CreatePhotoResult {
  photo: AlbumPhotoView
  /** Null when the photo is already confirmed. */
  uploads: { full: SignedUpload; thumb: SignedUpload } | null
  usage: PhotoUsage
}

export interface PhotoChanges {
  photos: AlbumPhotoView[]
  /** Hand this back as `since` next time. */
  cursor: number
  /** True when more changes wait beyond this page. */
  more: boolean
  usage: PhotoUsage
}

export const createPhotoInput = z.object({
  id: uuid,
  tripId: uuid,
  day: day.nullable(),
  itemId: uuid.nullable(),
  bookingId: uuid.nullable(),
  caption: text(CAPS.caption),
  favorite: z.boolean(),
  sortKey: z.number().finite(),
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
  takenAt: takenAt.nullable(),
  addedAt: moment,
  fileName: requiredText(CAPS.fileName),
  fileSize: z.number().int().min(0),
  fileModified: z.number().int().min(0),
  fullBytes: z.number().int().min(1).max(LIMITS.photoFullBytes),
  thumbBytes: z.number().int().min(1).max(LIMITS.photoThumbBytes),
})
export type CreatePhotoInput = z.infer<typeof createPhotoInput>

export const patchPhotoInput = z
  .object({
    day: day.nullable(),
    itemId: uuid.nullable(),
    bookingId: uuid.nullable(),
    caption: text(CAPS.caption),
    favorite: z.boolean(),
    sortKey: z.number().finite(),
    isCover: z.boolean(),
  })
  .partial()
  .refine((p) => Object.keys(p).length > 0, 'Nothing to change')
export type PatchPhotoInput = z.infer<typeof patchPhotoInput>

export const photoChangesQuery = z.object({ since: z.coerce.number().int().min(0).default(0) })
export const photoUrlQuery = z.object({ kind: z.enum(['full', 'thumb']) })

/** Cloud keys, never under the trip prefix (AC-17). */
export const photoKey = (ownerId: string, tripId: string, photoId: string, kind: 'full' | 'thumb') =>
  `photos/${ownerId}/${tripId}/${photoId}/${kind}.jpg`
