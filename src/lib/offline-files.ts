import { onlineManager, type QueryClient } from '@tanstack/react-query'
import { liveQuery } from 'dexie'
import * as React from 'react'
import type { BookingView, TripCard } from '../../shared/schema/index'
import { todayIst } from '../../shared/time'
import { api, ApiRequestError } from '@/lib/api'
import { deviceDb, isQuotaError, type FileState, type FileStatus } from '@/lib/device-store'
import { attachmentIds, downloadQueue, keepUntilFor, pastCleanup, type FileJob } from '@/lib/offline-file-rules'
import { queryClient } from '@/lib/query'
import { readLastUser } from '@/lib/session'

/**
 * Ticket files saved on the phone (spec 0011, AC-17 to AC-20). After each
 * sync, files of ongoing trips and trips starting within 30 days download one
 * at a time, nearest trip first, and land in Dexie as Blobs (never in the
 * service worker cache). Old files are cleaned up on the same run. The in app
 * viewer opens the saved copy first, and the signed link only when online.
 */

const NO_SPACE = 'Not enough space on this phone'
const DOWNLOAD_FAILED = "Couldn't download it"

// ---------------------------------------------------------------- running

/** Writes the saved trip data before any download, so running out of space only ever costs files (AC-19). */
let flushTripData: () => Promise<void> = async () => undefined

/** Set once from main.tsx with the persister's flush. */
export function setFlushBeforeFiles(flush: () => Promise<void>) {
  flushTripData = flush
}

let running: Promise<void> | null = null
let runAgain = false

/** Cleans up and downloads files now, or once more after the run in flight. Called after every sync. */
export function requestFileSync(qc: QueryClient = queryClient): Promise<void> {
  if (running) {
    runAgain = true
    return running
  }
  running = fileSyncOnce(qc)
    .catch(() => undefined)
    .finally(() => {
      running = null
      if (runAgain) {
        runAgain = false
        void requestFileSync(qc)
      }
    })
  return running
}

async function fileSyncOnce(qc: QueryClient) {
  const userId = readLastUser()?.id
  if (!userId) return
  const today = todayIst()
  await cleanUp(qc, today)
  if (!onlineManager.isOnline()) return

  const trips = qc.getQueryData<TripCard[]>(['trips']) ?? []
  const saved = new Set(await deviceDb().offlineFiles.toCollection().primaryKeys())
  const jobs = downloadQueue(trips, (id) => qc.getQueryData<BookingView[]>(['bookings', id]), saved, today)
  if (jobs.length === 0) return

  await flushTripData()
  askPersist()
  for (const job of jobs) {
    // Signed out, another person, or the signal dropped: stop; the next sync carries on.
    if (!onlineManager.isOnline() || readLastUser()?.id !== userId) return
    await downloadOne(qc, job, userId)
  }
}

let persistAsked = false
/** Asks the browser to keep this storage (AC-19). Once per app run. */
function askPersist() {
  if (persistAsked) return
  persistAsked = true
  void navigator.storage?.persist?.().catch(() => undefined)
}

/** True when the browser says this file can't fit, so it is skipped without spending data on it. */
async function clearlyNoRoom(size: number): Promise<boolean> {
  try {
    const est = await navigator.storage?.estimate?.()
    if (!est?.quota || est.usage === undefined) return false
    return est.quota - est.usage < size
  } catch {
    return false
  }
}

/** The file is still listed on the phone (not deleted meanwhile, trip not gone). */
function stillListed(qc: QueryClient, job: FileJob): boolean {
  const bookings = qc.getQueryData<BookingView[]>(['bookings', job.tripId])
  return !!bookings && attachmentIds(bookings).has(job.attachment.id)
}

async function setStatus(job: FileJob, state: FileState, reason: string | null) {
  await deviceDb()
    .fileStatus.put({
      attachmentId: job.attachment.id,
      tripId: job.tripId,
      state,
      reason,
      at: new Date().toISOString(),
    })
    .catch(() => undefined)
}

/** Downloads one file: signed link, then the file itself; only a complete Blob is written (AC-17, AC-19). */
async function downloadOne(qc: QueryClient, job: FileJob, userId: string) {
  const { tripId, attachment } = job
  if (await clearlyNoRoom(attachment.size)) return setStatus(job, 'skipped', NO_SPACE)

  let blob: Blob
  try {
    blob = await fetchFile(tripId, attachment.id)
  } catch (e) {
    // Deleted meanwhile: the next sync drops it from the booking, nothing to mark.
    if (e instanceof ApiRequestError && e.status === 404) return
    // Signed out on the server: the session check clears everything (AC-4).
    if (e instanceof ApiRequestError && e.status === 401) return
    return setStatus(job, 'failed', DOWNLOAD_FAILED)
  }

  // A sign out, account switch or trip removal while downloading: never write a file for someone who isn't a member.
  if (readLastUser()?.id !== userId || !stillListed(qc, job)) return

  const db = deviceDb()
  const now = new Date().toISOString()
  try {
    await db.transaction('rw', db.offlineFiles, db.fileStatus, async () => {
      await db.offlineFiles.put({
        attachmentId: attachment.id,
        tripId,
        bookingId: job.bookingId,
        blob,
        contentType: attachment.contentType,
        size: blob.size,
        savedAt: now,
        keepUntil: job.keepUntil,
      })
      await db.fileStatus.put({ attachmentId: attachment.id, tripId, state: 'saved', reason: null, at: now })
    })
  } catch (e) {
    await setStatus(job, isQuotaError(e) ? 'skipped' : 'failed', isQuotaError(e) ? NO_SPACE : DOWNLOAD_FAILED)
  }
}

/** The file from storage through a short lived signed link. Throws ApiRequestError from the API, or a plain Error. */
async function fetchFile(tripId: string, attachmentId: string): Promise<Blob> {
  const { url } = await (
    await api.trips[':id'].attachments[':attachmentId'].url.$get({ param: { id: tripId, attachmentId } })
  ).json()
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return res.blob()
}

// ---------------------------------------------------------------- cleanup (AC-20)

/**
 * Keeps saved files in step with the trips (AC-20): the cleanup date follows
 * the trip's dates, files past it go, and so do files whose attachment is no
 * longer on its booking or whose trip is no longer on the phone. Trips whose
 * bookings the phone hasn't loaded yet keep their files.
 */
async function cleanUp(qc: QueryClient, today: string) {
  const trips = qc.getQueryData<TripCard[]>(['trips'])
  if (!trips) return
  const byId = new Map(trips.map((t) => [t.id, t]))
  const db = deviceDb()
  const statuses = await db.fileStatus.toArray()

  const drop: string[] = []
  const keepUntil = new Map<string, string>()
  for (const s of statuses) {
    const trip = byId.get(s.tripId)
    if (!trip || pastCleanup(trip.endDay, today)) {
      drop.push(s.attachmentId)
      continue
    }
    const bookings = qc.getQueryData<BookingView[]>(['bookings', s.tripId])
    if (bookings && !attachmentIds(bookings).has(s.attachmentId)) {
      drop.push(s.attachmentId)
      continue
    }
    keepUntil.set(s.tripId, keepUntilFor(trip.endDay))
  }

  await db
    .transaction('rw', db.offlineFiles, db.fileStatus, async () => {
      if (drop.length) {
        await db.offlineFiles.bulkDelete(drop)
        await db.fileStatus.bulkDelete(drop)
      }
      for (const [tripId, date] of keepUntil) {
        await db.offlineFiles
          .where('tripId')
          .equals(tripId)
          .and((f) => f.keepUntil !== date)
          .modify({ keepUntil: date })
      }
    })
    .catch(() => undefined)
}

// ---------------------------------------------------------------- reading (AC-17, AC-18)

/** Each file's phone status for one trip, live. Empty while storage is unavailable. */
export function useFileStates(tripId: string): ReadonlyMap<string, FileState> {
  const [states, setStates] = React.useState<ReadonlyMap<string, FileState>>(new Map())
  React.useEffect(() => {
    const sub = liveQuery(() => deviceDb().fileStatus.where('tripId').equals(tripId).toArray()).subscribe({
      next: (rows: FileStatus[]) => setStates(new Map(rows.map((r) => [r.attachmentId, r.state]))),
      error: () => setStates(new Map()),
    })
    return () => sub.unsubscribe()
  }, [tripId])
  return states
}

export type ViewerFile =
  | { status: 'loading' }
  | { status: 'ready'; url: string; saved: boolean }
  | { status: 'error'; message: string }

/**
 * A file for the in app viewer (AC-17): the saved copy first, so it opens with
 * no signal and without using data; online otherwise, through the signed link.
 * The Blob URL is revoked when the viewer closes.
 */
export function useViewerFile(file: { tripId: string; attachmentId: string } | null): ViewerFile {
  // Tagged with the file it belongs to, so a newly opened file reads as loading without a reset.
  const [result, setResult] = React.useState<{ id: string; value: ViewerFile } | null>(null)
  const tripId = file?.tripId
  const attachmentId = file?.attachmentId
  React.useEffect(() => {
    if (!tripId || !attachmentId) return
    let url: string | null = null
    let live = true
    const setState = (value: ViewerFile) => setResult({ id: attachmentId, value })
    void (async () => {
      const row = await deviceDb()
        .offlineFiles.get(attachmentId)
        .catch(() => undefined)
      // A file still waiting to upload is only on this phone (spec 0029).
      const waiting = row
        ? undefined
        : await deviceDb()
            .fileOutbox.get(attachmentId)
            .catch(() => undefined)
      let blob = row?.blob ?? waiting?.blob
      if (!blob) {
        if (!onlineManager.isOnline()) {
          if (live) setState({ status: 'error', message: 'Not available offline' })
          return
        }
        try {
          blob = await fetchFile(tripId, attachmentId)
        } catch (e) {
          const message =
            e instanceof ApiRequestError
              ? e.status === 404
                ? 'This file was deleted'
                : e.message
              : "Couldn't download it. Check your connection."
          if (live) setState({ status: 'error', message })
          return
        }
      }
      if (!live) return
      url = URL.createObjectURL(blob)
      setState({ status: 'ready', url, saved: !!row })
    })()
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [tripId, attachmentId])
  return result && result.id === attachmentId ? result.value : { status: 'loading' }
}
