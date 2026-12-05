import Dexie, { type EntityTable } from 'dexie'
import type { MutationKey } from '@tanstack/react-query'
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import type { DehydratedState } from '@tanstack/react-query'

/**
 * The one IndexedDB database on this device (through Dexie). Version 1 holds
 * your own photos (spec 0008). Version 2 adds the offline tables (spec 0011):
 * the saved data cache, the queue of changes waiting to send, ticket files
 * saved for offline, their status, and changes the server refused. Version 3
 * adds the trip album (spec 0016): photos, their full images, and albums.
 *
 * This module imports nothing from the app, so any module can use it without
 * import cycles.
 */

export interface DeviceCover {
  userId: string
  tripId: string
  blob: Blob
  updatedAt: string
}

export type DeviceSettingKey = 'openingBackground'

export interface DeviceSetting {
  userId: string
  key: DeviceSettingKey
  blob: Blob
  updatedAt: string
}

/** The saved TanStack queries (one row, id 'app'). Mutations live in pendingChanges. */
export interface QueryCacheRow {
  id: 'app'
  client: PersistedClient
  buster: string
  savedAt: string
}

/** Changes waiting to send, kept apart from the data cache so an app update never drops them. */
export interface PendingChangesRow {
  id: 'app'
  userId: string
  mutations: DehydratedState['mutations']
  savedAt: string
}

export interface OfflineFile {
  attachmentId: string
  tripId: string
  bookingId: string
  blob: Blob
  contentType: string
  size: number
  savedAt: string
  /** YYYY-MM-DD: the trip's last day plus 7 days (AC-20). */
  keepUntil: string
}

export type FileState = 'saved' | 'failed' | 'skipped'

export interface FileStatus {
  attachmentId: string
  tripId: string
  state: FileState
  reason: string | null
  at: string
}

export interface FailedChange {
  id: string
  tripId: string
  mutationKey: MutationKey
  variables: unknown
  label: string
  reason: string
  status: number | null
  failedAt: string
  /** The id of the failed change this one follows (a later change to the same record), or null. */
  groupId: string | null
}

/** One photo in your trip album (spec 0016). The full image lives in `PhotoFile`, so lists stay light. */
export interface AlbumPhoto {
  id: string
  userId: string
  tripId: string
  /** YYYY-MM-DD, or null when no day is known. A day outside the trip shows under "Not on a trip day". */
  day: string | null
  itemId: string | null
  bookingId: string | null
  /** JPEG, longest side 480 px. */
  thumb: Blob
  /** Size of the full image. */
  width: number
  height: number
  /** The date taken as written in the photo, YYYY-MM-DDTHH:mm:ss, no time zone; null when unknown. */
  takenAt: string | null
  addedAt: string
  caption: string
  favorite: boolean
  sortKey: number
  fileName: string
  fileSize: number
  fileModified: number
}

export interface PhotoFile {
  photoId: string
  /** JPEG, longest side at most 2560 px. */
  blob: Blob
  size: number
}

export interface Album {
  userId: string
  tripId: string
  coverPhotoId: string | null
  tripName: string
  startDay: string
  endDay: string
  updatedAt: string
  /** When the last part of an export was handed to the browser (spec 0017); absent or null means never. */
  lastExportedAt?: string | null
}

export class DeviceDb extends Dexie {
  photos!: EntityTable<AlbumPhoto, 'id'>
  photoFiles!: EntityTable<PhotoFile, 'photoId'>
  albums!: EntityTable<Album>
  deviceCovers!: EntityTable<DeviceCover>
  deviceSettings!: EntityTable<DeviceSetting>
  queryCache!: EntityTable<QueryCacheRow, 'id'>
  pendingChanges!: EntityTable<PendingChangesRow, 'id'>
  offlineFiles!: EntityTable<OfflineFile, 'attachmentId'>
  fileStatus!: EntityTable<FileStatus, 'attachmentId'>
  failedChanges!: EntityTable<FailedChange, 'id'>

  constructor() {
    super('trip-album-device')
    this.version(1).stores({
      deviceCovers: '[userId+tripId], userId',
      deviceSettings: '[userId+key]',
    })
    this.version(2).stores({
      queryCache: 'id',
      pendingChanges: 'id',
      offlineFiles: 'attachmentId, tripId, keepUntil',
      fileStatus: 'attachmentId, tripId',
      failedChanges: 'id, tripId, groupId',
    })
    // Spec 0016: the trip album. Never sent to the server.
    this.version(3).stores({
      photos: 'id, [userId+tripId], [userId+tripId+day], [userId+tripId+fileName+fileSize]',
      photoFiles: 'photoId',
      albums: '[userId+tripId], userId',
    })
  }
}

let instance: DeviceDb | null = null

export function deviceDb(): DeviceDb {
  instance ??= new DeviceDb()
  return instance
}

/** True for the error a browser throws when storage is full. */
export function isQuotaError(e: unknown): boolean {
  if (!(e instanceof Error)) return false
  if (e.name === 'QuotaExceededError') return true
  // Dexie wraps the DOM error; the original sits on `inner`.
  const inner = (e as { inner?: unknown }).inner
  return inner instanceof Error && inner.name === 'QuotaExceededError'
}
