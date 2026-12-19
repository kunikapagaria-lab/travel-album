import { api, ApiRequestError } from '@/lib/api'
import { type Album, type AlbumPhoto, deviceDb, type OutboxRow, type PhotoSyncRow } from '@/lib/device-store'
import { KICK_EVENT, kickSync, outboxRows, queueUpload } from '@/lib/photo-outbox'
import { backoffMs, nextWake, pickRunnable, UPLOAD_LANES, type Usage } from '@/lib/photo-sync-rules'
import { queryClient } from '@/lib/query'
import { tripsQuery } from '@/lib/trips'
import type { AlbumPhotoView, CreatePhotoResult } from '../../shared/schema/index'

/**
 * Album photo sync (spec 0022). The phone keeps the working copy; this module
 * mirrors it to your account in the background. Two halves:
 * - the pusher sends the outbox (uploads, edits, deletes), two at a time;
 * - the puller asks the server for changes since its cursor and applies them.
 * Photos are private to the account. Nothing here is awaited by adding a photo
 * (AC-2): the album code only queues a row and calls `kickSync`.
 */

/** A pull re-reads this many cursor steps back, so a change that landed out of order is never missed. */
const OVERLAP = 10
const PULL_LANES = 4
const PULL_DEBOUNCE_MS = 1500

const db = () => deviceDb()

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine

// ---------------------------------------------------------------------------
// Pulling
// ---------------------------------------------------------------------------

async function readUsage(userId: string): Promise<Usage | null> {
  return (await db().photoSync.get(userId))?.usage ?? null
}

async function saveSync(userId: string, patch: Partial<Omit<PhotoSyncRow, 'userId'>>): Promise<void> {
  const row = (await db().photoSync.get(userId)) ?? { userId, cursor: 0, usage: null }
  await db().photoSync.put({ ...row, ...patch })
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download failed (${res.status})`)
  return res.blob()
}

async function signedBlob(photoId: string, kind: 'full' | 'thumb'): Promise<Blob> {
  const res = await api.photos[':id'].url.$get({ param: { id: photoId }, query: { kind } })
  const { url } = await res.json()
  return fetchBlob(url)
}

/** The fields a server record controls on the phone. */
const fieldsOf = (v: AlbumPhotoView) => ({
  day: v.day,
  itemId: v.itemId,
  bookingId: v.bookingId,
  caption: v.caption,
  favorite: v.favorite,
  sortKey: v.sortKey,
})

/** Removes a photo from this phone because it was deleted elsewhere (AC-6), clearing the album cover if it was that one. */
async function removeLocal(userId: string, photoId: string): Promise<void> {
  const d = db()
  await d.transaction('rw', ['photos', 'photoFiles', 'albums', 'deviceCovers', 'photoOutbox'], async () => {
    const photo = await d.photos.get(photoId)
    if (!photo || photo.userId !== userId) return
    await d.photos.delete(photoId)
    await d.photoFiles.delete(photoId)
    await d.photoOutbox.where('[userId+photoId]').equals([userId, photoId]).delete()
    const album = await d.albums.get([userId, photo.tripId] as never)
    if (album?.coverPhotoId === photoId) {
      await d.albums.update([userId, photo.tripId] as never, { coverPhotoId: null })
      await d.deviceCovers.delete([userId, photo.tripId] as never)
    }
  })
}

/**
 * Makes sure an album row exists for a trip that has photos here (AC-10). The
 * name and days come from the trip list when it is saved on this phone, else
 * from the photos themselves.
 */
async function ensureAlbumRow(userId: string, tripId: string, days: readonly string[]): Promise<void> {
  const d = db()
  if (await d.albums.get([userId, tripId] as never)) return
  const trip = queryClient.getQueryData(tripsQuery.queryKey)?.find((t) => t.id === tripId)
  const sorted = [...days].sort()
  const album: Album = {
    userId,
    tripId,
    coverPhotoId: null,
    tripName: trip?.name ?? 'Trip album',
    startDay: trip?.startDay ?? sorted[0] ?? new Date().toISOString().slice(0, 10),
    endDay: trip?.endDay ?? sorted[sorted.length - 1] ?? new Date().toISOString().slice(0, 10),
    updatedAt: new Date().toISOString(),
    lastExportedAt: null,
  }
  await d.albums.add(album)
}

/** Downloads previews for records this phone has no row for, a few at a time. Null means the download failed. */
async function downloadThumbs(userId: string, views: readonly AlbumPhotoView[]): Promise<Map<string, Blob | null>> {
  const need: string[] = []
  for (const v of views) {
    if (v.state !== 'ready') continue
    const local = await db().photos.get(v.id)
    if (!local) need.push(v.id)
  }
  const out = new Map<string, Blob | null>()
  let next = 0
  const lane = async () => {
    while (next < need.length) {
      const id = need[next++]!
      try {
        out.set(id, await signedBlob(id, 'thumb'))
      } catch {
        out.set(id, null)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PULL_LANES, need.length) }, lane))
  void userId
  return out
}

/** Applies one record. Returns false when it could not be applied yet (its preview did not download). */
async function applyView(userId: string, v: AlbumPhotoView, thumb: Blob | null): Promise<boolean> {
  const d = db()
  if (v.state === 'deleted') {
    await removeLocal(userId, v.id)
    return true
  }
  if (v.state !== 'ready') return true
  const local = await d.photos.get(v.id)
  if (local) {
    if (local.userId !== userId) return true
    const queued = await d.photoOutbox.where('[userId+photoId]').equals([userId, v.id]).toArray()
    // A change made here and not yet sent wins over what the server last saw: it is newer (AC-5).
    const holdFields = queued.some((r) => r.kind === 'patch')
    if (local.sync === 'ready' && (local.rev ?? 0) >= v.cursor) return true
    await d.transaction('rw', ['photos', 'photoOutbox'], async () => {
      await d.photos.update(v.id, {
        ...(holdFields ? {} : fieldsOf(v)),
        sync: 'ready',
        syncError: null,
        rev: v.cursor,
        updatedAt: v.updatedAt,
        fullBytes: v.fullBytes,
      })
      // The upload this phone was still trying has already landed.
      await d.photoOutbox.delete(`upload:${v.id}`)
    })
    return true
  }
  // The same file waiting here under another id: its own upload will adopt this record (AC-9).
  const twin = await d.photos.where('[userId+tripId+fileName+fileSize]').equals([userId, v.tripId, v.fileName, v.fileSize]).first()
  if (twin && twin.fileModified === v.fileModified && twin.sync !== 'ready') return true
  if (!thumb) return false
  const row: AlbumPhoto = {
    id: v.id,
    userId,
    tripId: v.tripId,
    thumb,
    width: v.width,
    height: v.height,
    takenAt: v.takenAt,
    addedAt: v.addedAt,
    fileName: v.fileName,
    fileSize: v.fileSize,
    fileModified: v.fileModified,
    ...fieldsOf(v),
    sync: 'ready',
    syncError: null,
    rev: v.cursor,
    updatedAt: v.updatedAt,
    fullBytes: v.fullBytes,
  }
  await d.photos.put(row)
  return true
}

/** Lets uploads that waited for space try again once room has opened up (AC-15). */
async function unblockQuota(userId: string): Promise<void> {
  const usage = await readUsage(userId)
  if (!usage) return
  const d = db()
  const blocked = await d.photoOutbox.where('userId').equals(userId).filter((r) => r.blocked).toArray()
  let room = usage.cap - usage.bytes
  let any = false
  for (const row of blocked.sort((a, b) => a.seq - b.seq)) {
    const photo = await d.photos.get(row.photoId)
    const file = await d.photoFiles.get(row.photoId)
    const need = (photo?.thumb.size ?? 0) + (file?.size ?? 0)
    if (need > room) continue
    room -= need
    any = true
    await d.photoOutbox.update(row.id, { blocked: false, tries: 0, nextTry: 0 })
    await d.photos.update(row.photoId, { syncError: null })
  }
  if (any) kickSync()
}

let pulling: Promise<void> | null = null

/**
 * Refreshes this phone from the server (AC-8): asks only for changes since the
 * last cursor. Safe to call often; calls made while one runs share it.
 */
export function pullChanges(userId: string): Promise<void> {
  if (!isOnline()) return Promise.resolve()
  pulling ??= doPull(userId)
    .catch(() => undefined)
    .finally(() => {
      pulling = null
    })
  return pulling
}

async function doPull(userId: string): Promise<void> {
  const saved = (await db().photoSync.get(userId)) ?? { userId, cursor: 0, usage: null }
  let since = Math.max(0, saved.cursor - OVERLAP)
  let cursor = saved.cursor
  for (;;) {
    const body = await (await api.photos.$get({ query: { since: String(since) } })).json()
    const thumbs = await downloadThumbs(userId, body.photos)
    const tripDays = new Map<string, string[]>()
    let stoppedAt = -1
    for (const [i, v] of body.photos.entries()) {
      if (!(await applyView(userId, v, thumbs.get(v.id) ?? null))) {
        stoppedAt = i
        break
      }
      if (v.state === 'ready' && v.day) tripDays.set(v.tripId, [...(tripDays.get(v.tripId) ?? []), v.day])
      else if (v.state === 'ready') tripDays.set(v.tripId, tripDays.get(v.tripId) ?? [])
    }
    for (const [tripId, days] of tripDays) await ensureAlbumRow(userId, tripId, days)
    const applied = stoppedAt === -1 ? body.photos : body.photos.slice(0, stoppedAt)
    if (applied.length) cursor = Math.max(cursor, applied[applied.length - 1]!.cursor)
    await saveSync(userId, { cursor: stoppedAt === -1 ? Math.max(cursor, body.cursor) : cursor, usage: body.usage })
    // A record that could not be applied is tried again next time; keep going only when everything landed.
    if (stoppedAt !== -1 || !body.more) break
    since = body.cursor
  }
  await unblockQuota(userId)
  window.dispatchEvent(new Event('photosync:pulled'))
}

let pullTimer: ReturnType<typeof setTimeout> | undefined
/** A pull soon, joining several requests (after an upload or a delete) into one. */
function pullSoon(userId: string) {
  clearTimeout(pullTimer)
  pullTimer = setTimeout(() => void pullChanges(userId), PULL_DEBOUNCE_MS)
}

// ---------------------------------------------------------------------------
// Full images on demand (AC-7)
// ---------------------------------------------------------------------------

const opening = new Map<string, Promise<Blob | null>>()

/**
 * The full image of a photo: from this phone when it is here, else downloaded
 * once and kept. Null when it is not here and cannot be fetched now.
 */
export function ensureFull(photoId: string): Promise<Blob | null> {
  const known = opening.get(photoId)
  if (known) return known
  const run = (async () => {
    try {
      const have = await db().photoFiles.get(photoId)
      if (have) return have.blob
      if (!isOnline()) return null
      const blob = await signedBlob(photoId, 'full')
      await db().photoFiles.put({ photoId, blob, size: blob.size })
      return blob
    } catch {
      return null
    }
  })().finally(() => opening.delete(photoId))
  opening.set(photoId, run)
  return run
}

// ---------------------------------------------------------------------------
// Pushing
// ---------------------------------------------------------------------------

class Retry extends Error {}

const statusOf = (e: unknown) => (e instanceof ApiRequestError ? e.status : null)

async function putFile(url: string, headers: Record<string, string>, blob: Blob): Promise<void> {
  const res = await fetch(url, { method: 'PUT', headers, body: blob })
  if (!res.ok) throw new Retry(`upload failed (${res.status})`)
}

/** Replaces this phone's row with the server's record of the same file, then forgets the extra upload (AC-9). */
async function adoptExisting(userId: string, local: AlbumPhoto, v: AlbumPhotoView): Promise<void> {
  const d = db()
  await d.transaction('rw', ['photos', 'photoFiles', 'albums', 'photoOutbox'], async () => {
    const file = await d.photoFiles.get(local.id)
    if (!(await d.photos.get(v.id))) {
      await d.photos.add({ ...local, id: v.id, ...fieldsOf(v), sync: 'ready', syncError: null, rev: v.cursor, updatedAt: v.updatedAt, fullBytes: v.fullBytes })
      if (file) await d.photoFiles.add({ photoId: v.id, blob: file.blob, size: file.size })
    }
    await d.photos.delete(local.id)
    await d.photoFiles.delete(local.id)
    await d.photoOutbox.where('[userId+photoId]').equals([userId, local.id]).delete()
    const album = await d.albums.get([userId, local.tripId] as never)
    if (album?.coverPhotoId === local.id) await d.albums.update([userId, local.tripId] as never, { coverPhotoId: v.id })
  })
}

async function uploadOne(userId: string, row: OutboxRow): Promise<void> {
  const d = db()
  const photo = await d.photos.get(row.photoId)
  if (!photo || photo.userId !== userId || photo.sync === 'ready') return void (await d.photoOutbox.delete(row.id))
  const file = await d.photoFiles.get(photo.id)
  if (!file) {
    await d.photos.update(photo.id, { syncError: 'rejected' })
    return void (await d.photoOutbox.delete(row.id))
  }
  let created: CreatePhotoResult
  try {
    const res = await api.photos.$post({
      json: {
        id: photo.id,
        tripId: photo.tripId,
        day: photo.day,
        itemId: photo.itemId,
        bookingId: photo.bookingId,
        caption: photo.caption,
        favorite: photo.favorite,
        sortKey: photo.sortKey,
        width: photo.width,
        height: photo.height,
        takenAt: photo.takenAt,
        addedAt: photo.addedAt,
        fileName: photo.fileName || 'photo.jpg',
        fileSize: photo.fileSize,
        fileModified: photo.fileModified,
        fullBytes: file.size,
        thumbBytes: photo.thumb.size,
      },
    })
    created = (await res.json()) as CreatePhotoResult
  } catch (e) {
    if (e instanceof ApiRequestError && e.code === 'duplicate') {
      const view = (e.body as { photo?: AlbumPhotoView } | null)?.photo
      // The other device may still be uploading it: wait, and either it lands or the server clears it.
      if (!view || view.state !== 'ready') throw new Retry('duplicate not ready')
      await adoptExisting(userId, photo, view)
      return
    }
    if (e instanceof ApiRequestError && e.code === 'photo_quota') {
      await d.photos.update(photo.id, { syncError: 'quota' })
      await d.photoOutbox.update(row.id, { blocked: true })
      await saveSync(userId, { usage: await readUsage(userId) })
      return
    }
    throw e
  }
  if (created.uploads) {
    await putFile(created.uploads.full.url, created.uploads.full.headers, file.blob)
    await putFile(created.uploads.thumb.url, created.uploads.thumb.headers, photo.thumb)
  }
  const confirmed = await (await api.photos[':id'].confirm.$post({ param: { id: photo.id } })).json()
  await d.transaction('rw', ['photos', 'photoOutbox'], async () => {
    await d.photos.update(photo.id, {
      sync: 'ready',
      syncError: null,
      rev: confirmed.cursor,
      updatedAt: confirmed.updatedAt,
      fullBytes: confirmed.fullBytes,
    })
    await d.photoOutbox.delete(row.id)
  })
}

async function patchOne(row: OutboxRow): Promise<void> {
  try {
    await api.photos[':id'].$patch({ param: { id: row.photoId }, json: row.payload as never })
  } catch (e) {
    // The photo is gone on the server: nothing left to change.
    if (statusOf(e) !== 404) throw e
  }
  await db().photoOutbox.delete(row.id)
}

async function deleteOne(row: OutboxRow): Promise<void> {
  await api.photos[':id'].$delete({ param: { id: row.photoId } })
  await db().photoOutbox.delete(row.id)
}

export interface PhotoSyncHandle {
  stop(): void
}

/**
 * Starts syncing for the signed in person: queues uploads for photos that were
 * never backed up (AC-4), then sends the outbox whenever the app opens, the
 * phone comes online, or something is queued, and pulls changes (AC-8).
 * Returns a handle to stop it (sign out, another account).
 */
export function startPhotoSync(userId: string): PhotoSyncHandle {
  let stopped = false
  let signedOut = false
  let running = false
  let again = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const active = new Map<string, Promise<void>>()

  const execute = async (row: OutboxRow) => {
    try {
      if (row.kind === 'upload') await uploadOne(userId, row)
      else if (row.kind === 'patch') await patchOne(row)
      else await deleteOne(row)
      pullSoon(userId)
    } catch (e) {
      const status = statusOf(e)
      if (status === 401) {
        signedOut = true
        return
      }
      // A change the server refuses for good is dropped; a photo that was refused says so.
      if (status !== null && status >= 400 && status < 500 && status !== 429 && status !== 408 && status !== 409 && status !== 404) {
        if (row.kind === 'upload') await db().photos.update(row.photoId, { syncError: 'rejected' }).catch(() => undefined)
        await db().photoOutbox.delete(row.id).catch(() => undefined)
        return
      }
      const tries = row.tries + 1
      await db().photoOutbox.update(row.id, { tries, nextTry: Date.now() + backoffMs(tries) }).catch(() => undefined)
    }
  }

  async function ensureUploads() {
    const rows = await db().photos.where('[userId+tripId]').between([userId, ''], [userId, '￿']).toArray()
    for (const p of rows) if (p.sync !== 'ready' && p.syncError !== 'rejected') await queueUpload(db(), p)
  }

  async function pass() {
    for (;;) {
      if (stopped || signedOut || !isOnline()) break
      const rows = await outboxRows(userId)
      const albums = await db().albums.where('userId').equals(userId).toArray()
      const rank = new Map(albums.map((a) => [a.tripId, Date.parse(a.startDay) || 0]))
      const runnable = pickRunnable(rows, Date.now(), new Set(active.keys()), rank)
      while (active.size < UPLOAD_LANES && runnable.length) {
        const row = runnable.shift()!
        active.set(
          row.photoId,
          execute(row).finally(() => active.delete(row.photoId)),
        )
      }
      if (active.size === 0) {
        const wake = nextWake(rows, Date.now())
        if (wake !== null) timer = setTimeout(tick, Math.max(500, wake - Date.now()))
        break
      }
      await Promise.race(active.values())
    }
  }

  async function tick() {
    clearTimeout(timer)
    if (stopped) return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        await pass()
      } while (again && !stopped)
    } catch {
      // The database is unavailable: nothing to send until it is back.
    } finally {
      running = false
    }
  }

  const onKick = () => void tick()
  const onOnline = () => {
    void tick()
    void pullChanges(userId)
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') onOnline()
  }
  const onAlbumOpen = () => void pullChanges(userId)
  window.addEventListener(KICK_EVENT, onKick)
  window.addEventListener('online', onOnline)
  window.addEventListener('photosync:album-open', onAlbumOpen)
  document.addEventListener('visibilitychange', onVisible)

  void ensureUploads()
    .catch(() => undefined)
    .then(() => {
      void tick()
      void pullChanges(userId)
    })

  return {
    stop() {
      stopped = true
      clearTimeout(timer)
      clearTimeout(pullTimer)
      window.removeEventListener(KICK_EVENT, onKick)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('photosync:album-open', onAlbumOpen)
      document.removeEventListener('visibilitychange', onVisible)
    },
  }
}

/** Opening the album asks for a refresh (AC-8). */
export function requestAlbumRefresh(): void {
  window.dispatchEvent(new Event('photosync:album-open'))
}
