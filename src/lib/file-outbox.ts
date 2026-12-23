import { onlineManager } from '@tanstack/react-query'
import { liveQuery } from 'dexie'
import * as React from 'react'
import { toast } from '@/components/ui/sonner'
import { api, ApiRequestError } from '@/lib/api'
import { deviceDb, isQuotaError, type FileOutboxRow } from '@/lib/device-store'
import { checkPickedFile } from '@/lib/file-rules'
import { nextFileWake, outcomeOf, pickNextFile, type FileFailure } from '@/lib/file-outbox-rules'
import { waitingTripIds } from '@/lib/offline-queue'
import { queryClient } from '@/lib/query'
import { readLastUser } from '@/lib/session'
import { requestSync } from '@/lib/sync'
import { STORAGE_NOT_SET_UP } from '@/lib/booking-files'

/**
 * Ticket files waiting on the phone (spec 0029). A picked file is kept in
 * IndexedDB at once, with or without a signal, and goes up in the background:
 * one at a time, after its booking exists on the server, retried with a growing
 * wait. A reload or a closed app loses nothing. The file stays only on this
 * phone until it is uploaded.
 */

export type PickedFile = { id: string; file: File }

/** A waiting file as the screens see it (no file bytes). */
export type Upload = {
  id: string
  tripId: string
  bookingId: string
  fileName: string
  contentType: string
  size: number
  status: 'waiting' | 'uploading' | 'failed'
  /** 0 to 1, while uploading. */
  progress: number
  error?: string
}

type View = Omit<FileOutboxRow, 'blob'>

let rows: View[] = []
let uploadingId: string | null = null
let progress = 0
let snapshot: Upload[] = []
const listeners = new Set<() => void>()

const userId = () => readLastUser()?.id ?? null

function publish() {
  const me = userId()
  snapshot = rows
    .filter((r) => r.userId === me)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((r) => ({
      id: r.id,
      tripId: r.tripId,
      bookingId: r.bookingId,
      fileName: r.fileName,
      contentType: r.contentType,
      size: r.size,
      status: r.state === 'failed' ? 'failed' : r.id === uploadingId ? 'uploading' : 'waiting',
      progress: r.id === uploadingId ? progress : 0,
      error: r.error,
    }))
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** This booking's files that are waiting, uploading or failed, in pick order. */
export function useUploads(bookingId: string | null | undefined): Upload[] {
  const all = React.useSyncExternalStore(subscribe, () => snapshot)
  return React.useMemo(() => (bookingId ? all.filter((u) => u.bookingId === bookingId) : []), [all, bookingId])
}

/** How many files are still going up, for the sync bar. A failed file shows Retry on its booking instead. */
export function useWaitingFilesCount(): number {
  const all = React.useSyncExternalStore(subscribe, () => snapshot)
  return all.filter((u) => u.status !== 'failed').length
}

/** Every file kept on this phone that is not on the server, for the sign out warning. */
export const waitingFilesCount = (): number => snapshot.length

// ---------------------------------------------------------------- adding and removing

/** Keeps picked files on the phone to upload to a booking. Returns messages for files it could not keep. */
export async function queueFiles(tripId: string, bookingId: string, picked: readonly PickedFile[]): Promise<string[]> {
  const me = userId()
  if (!me) return ['Sign in to add files']
  const bad: string[] = []
  const db = deviceDb()
  for (const p of picked) {
    const check = checkPickedFile(p.file)
    if (!check.ok) {
      bad.push(check.error)
      continue
    }
    try {
      await db.fileOutbox.put({
        id: p.id,
        userId: me,
        tripId,
        bookingId,
        blob: p.file,
        fileName: p.file.name,
        contentType: check.contentType,
        size: p.file.size,
        state: 'waiting',
        tries: 0,
        nextTry: 0,
        createdAt: Date.now(),
      })
    } catch (e) {
      bad.push(
        isQuotaError(e)
          ? `Not enough space on this phone to keep ${p.file.name}`
          : `Couldn't keep ${p.file.name} on this phone`,
      )
    }
  }
  kickFiles()
  return bad
}

export async function removeUpload(id: string): Promise<void> {
  if (id === uploadingId) return
  await deviceDb().fileOutbox.delete(id)
}

/** Drops every waiting file of a booking, e.g. once it is deleted. */
export async function forgetUploads(bookingId: string): Promise<void> {
  const me = userId()
  const ids = rows.filter((r) => r.bookingId === bookingId && r.userId === me && r.id !== uploadingId).map((r) => r.id)
  await deviceDb().fileOutbox.bulkDelete(ids)
}

/** Puts a failed file back in line. */
export async function retryUpload(id: string): Promise<void> {
  await deviceDb().fileOutbox.update(id, { state: 'waiting', tries: 0, nextTry: 0, error: undefined })
  kickFiles()
}

// ---------------------------------------------------------------- the background upload

function putWithProgress(url: string, blob: Blob, contentType: string, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('content-type', contentType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`))
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(blob)
  })
}

function failureOf(e: unknown): FileFailure {
  if (e instanceof ApiRequestError) {
    if (e.message === STORAGE_NOT_SET_UP) toast(STORAGE_NOT_SET_UP)
    return { network: false, status: e.status, message: e.message }
  }
  return { network: true }
}

let timer: ReturnType<typeof setTimeout> | null = null
let pumping = false
let again = false

/** Looks for the next file to send. Safe to call at any time; runs one pass at a time. */
export function kickFiles(): void {
  if (pumping) {
    again = true
    return
  }
  void pump()
}

async function pump(): Promise<void> {
  pumping = true
  try {
    do {
      again = false
      if (timer) clearTimeout(timer)
      timer = null
      const me = userId()
      if (!me || !onlineManager.isOnline()) continue
      const now = Date.now()
      const mine = rows.filter((r) => r.userId === me)
      const next = pickNextFile(mine, now, waitingTripIds(queryClient), false)
      if (next) {
        await sendOne(next.id)
        again = true
        continue
      }
      const wake = nextFileWake(mine, now)
      if (wake !== null) timer = setTimeout(kickFiles, Math.max(500, wake - now))
    } while (again)
  } finally {
    pumping = false
  }
}

async function sendOne(id: string): Promise<void> {
  const db = deviceDb()
  const row = await db.fileOutbox.get(id)
  if (!row) return
  uploadingId = id
  progress = 0
  publish()
  try {
    const param = { id: row.tripId, bookingId: row.bookingId }
    const meta = { fileName: row.fileName, contentType: row.contentType, size: row.size }
    const link = await (
      await api.trips[':id'].bookings[':bookingId'].attachments.upload.$post({ param, json: { id, ...meta } })
    ).json()
    await putWithProgress(link.url, row.blob, row.contentType, (p) => {
      progress = p
      publish()
    })
    await api.trips[':id'].bookings[':bookingId'].attachments[':attachmentId'].confirm.$post({
      param: { ...param, attachmentId: id },
      json: meta,
    })
    await db.fileOutbox.delete(id)
    requestSync()
  } catch (e) {
    const tries = row.tries + 1
    const out = outcomeOf(failureOf(e), tries, Date.now())
    if (out.kind === 'done') {
      await db.fileOutbox.delete(id)
      requestSync()
    } else if (out.kind === 'drop') {
      await db.fileOutbox.delete(id)
      toast(`${row.fileName}: ${out.message}`)
    } else if (out.kind === 'failed') {
      await db.fileOutbox.update(id, { state: 'failed', tries, error: out.message })
    } else {
      await db.fileOutbox.update(id, { tries, nextTry: out.nextTry })
    }
  } finally {
    uploadingId = null
    publish()
  }
}

// ---------------------------------------------------------------- start and clear

let started = false

/** Starts watching the waiting files once, from main.tsx. */
export function startFileOutbox(): void {
  if (started) return
  started = true
  liveQuery(() => deviceDb().fileOutbox.toArray()).subscribe({
    next: (list) => {
      rows = list.map(({ blob: _blob, ...rest }) => rest)
      publish()
      kickFiles()
    },
    error: () => undefined,
  })
  onlineManager.subscribe((online) => {
    if (online) kickFiles()
  })
  // A booking's own change finished sending: its files can go now.
  queryClient.getMutationCache().subscribe(() => kickFiles())
}

/** Sign out: every waiting file goes. */
export async function clearAllFiles(): Promise<void> {
  await deviceDb().fileOutbox.clear()
}
