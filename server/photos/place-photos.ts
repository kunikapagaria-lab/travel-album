import { waitUntil } from '@vercel/functions'
import type { CoverPhoto, CoverPhotoPick, PhotoRef, PlacePhotosResponse } from '../../shared/schema/photo.js'
import { placeKey } from '../../shared/schema/photo.js'
import { db } from '../db.js'
import { ApiError } from '../errors.js'
import { getPhotoSource, PhotoSourceError } from './index.js'

/**
 * Place photo search with a 30 day cache (spec 0008). One Unsplash search per
 * place per 30 days; on an Unsplash error any cached answer is served instead.
 * The TTL index (server/indexes.ts) removes old entries.
 */

export const PLACE_PHOTOS_TTL_SECONDS = 30 * 24 * 60 * 60

/** Server only cache. Never returned whole: responses strip downloadLocation. */
export interface PlacePhotosDoc {
  _id: string
  query: string
  photos: PhotoRef[]
  fetchedAt: Date
}

export const placePhotos = db.collection<PlacePhotosDoc>('placePhotos')

const log = (msg: string, extra: Record<string, unknown> = {}) =>
  console.warn(JSON.stringify({ level: 'warn', msg, ...extra }))

export function toCoverPhoto(ref: PhotoRef): CoverPhoto {
  const { downloadLocation: _drop, ...photo } = ref
  return photo
}

function fresh(doc: PlacePhotosDoc, now: Date): boolean {
  return now.getTime() - doc.fetchedAt.getTime() < PLACE_PHOTOS_TTL_SECONDS * 1000
}

/** The cached refs for a place, searching Unsplash when the cache is empty or old. Null when unavailable. */
export async function placePhotoRefs(placeName: string, now: Date = new Date()): Promise<PhotoRef[] | null> {
  const key = placeKey(placeName)
  const cached = await placePhotos.findOne({ _id: key })
  if (cached && fresh(cached, now)) return cached.photos

  const source = getPhotoSource()
  if (!source) return cached?.photos ?? null
  try {
    const photos = await source.searchPhotos(placeName)
    // An upsert, so two people searching the same place at once write one entry.
    await placePhotos.updateOne(
      { _id: key },
      { $set: { query: placeName, photos, fetchedAt: now } },
      { upsert: true },
    )
    return photos
  } catch (e) {
    if (!(e instanceof PhotoSourceError)) throw e
    log('place photo search failed', { place: key, error: e.message })
    return cached?.photos ?? null
  }
}

/** GET /api/place-photos (AC-18, AC-23). Never fails for Unsplash trouble. */
export async function searchPlacePhotos(placeName: string): Promise<PlacePhotosResponse> {
  const refs = await placePhotoRefs(placeName)
  if (refs === null) return { status: 'unavailable', photos: [] }
  return { status: 'ok', photos: refs.map(toCoverPhoto) }
}

/**
 * Builds the stored cover photo for a pick (spec 0008): from the cache entry
 * for that place, else from Unsplash by id. Null when it can't be resolved.
 * The client never supplies a URL or credit.
 */
export async function resolveCoverPhoto(pick: CoverPhotoPick): Promise<CoverPhoto | null> {
  const cached = await placePhotos.findOne({ _id: placeKey(pick.place) })
  let ref = cached?.photos.find((p) => p.photoId === pick.photoId) ?? null
  if (!ref) {
    const source = getPhotoSource()
    if (!source) return null
    try {
      ref = await source.getPhoto(pick.photoId, pick.place)
    } catch (e) {
      if (!(e instanceof PhotoSourceError)) throw e
      log('place photo lookup failed', { photoId: pick.photoId, error: e.message })
      return null
    }
  }
  if (!ref) return null
  trackUse(ref)
  return { ...toCoverPhoto(ref), place: pick.place }
}

/** Unsplash asks for a ping when a photo is used. In the background, so it never slows the save. */
function trackUse(ref: PhotoRef) {
  const source = getPhotoSource()
  if (!source) return
  waitUntil(source.trackDownload(ref.downloadLocation))
}

/** A pick's place must be one of the trip's destinations. */
export function checkPickPlace(pick: CoverPhotoPick, destinations: readonly string[]): void {
  if (!destinations.includes(pick.place)) {
    throw new ApiError('validation_error', 'That photo is for a place this trip does not have', {
      coverPhoto: 'Pick a photo for one of the trip places',
    })
  }
}

/**
 * A place photo to start a trip on when nobody picked one: the top photo of the
 * first destination that has any. Null with no destinations, no Unsplash key,
 * or an Unsplash problem; a trip never waits on, or fails for, a photo.
 */
export async function defaultCoverPhoto(destinations: readonly string[]): Promise<CoverPhoto | null> {
  for (const place of destinations) {
    try {
      const refs = await placePhotoRefs(place)
      const top = refs?.[0]
      if (!top) continue
      const photo = await resolveCoverPhoto({ place, photoId: top.photoId })
      if (photo) return photo
    } catch (e) {
      log('default cover failed', { place: placeKey(place), error: e instanceof Error ? e.message : 'unknown' })
    }
  }
  return null
}
