import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from '@/components/ui/sonner'
import { api, ApiRequestError } from '@/lib/api'
import { checkPickedFile } from '@/lib/file-rules'
import { requestSync } from '@/lib/sync'
import { errorText } from '@/lib/trips'
import type { BookingView } from '../../shared/schema/booking-api'

/**
 * Ticket files on the device side (spec 0007, AC-7 to AC-9, AC-15). A picked
 * file goes: ask the API for a signed link, PUT it straight to storage with
 * progress, then confirm. Files in flight or failed live in a small store
 * here, outside any sheet, so a failed one still shows Retry and Remove on the
 * booking's details after the form closes. They live only in this tab's
 * memory: a reload drops them (the booking itself is always kept).
 */

export type PickedFile = { id: string; file: File }

export type Upload = {
  id: string
  tripId: string
  bookingId: string
  file: File
  status: 'uploading' | 'failed'
  /** 0 to 1. */
  progress: number
  error?: string
}

let uploads: Upload[] = []
const listeners = new Set<() => void>()

function change(next: Upload[]) {
  uploads = next
  for (const l of listeners) l()
}
const patch = (id: string, fields: Partial<Upload>) =>
  change(uploads.map((u) => (u.id === id ? { ...u, ...fields } : u)))

/** This booking's files that are uploading or failed, in pick order. */
export function useUploads(bookingId: string | null | undefined): Upload[] {
  const all = React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => uploads,
  )
  return React.useMemo(() => (bookingId ? all.filter((u) => u.bookingId === bookingId) : []), [all, bookingId])
}

const STORAGE_NOT_SET_UP = "File storage isn't set up yet"

/** Error text for file actions: storage not set up shows its own words (AC-15). */
export function fileErrorText(e: unknown): string {
  if (e instanceof ApiRequestError && e.message === STORAGE_NOT_SET_UP) return STORAGE_NOT_SET_UP
  return errorText(e)
}

function putWithProgress(url: string, file: File, contentType: string, onProgress: (p: number) => void): Promise<void> {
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
    xhr.send(file)
  })
}

async function runUpload(_queryClient: QueryClient, u: Upload): Promise<boolean> {
  const check = checkPickedFile(u.file)
  if (!check.ok) {
    patch(u.id, { status: 'failed', error: check.error })
    return false
  }
  const meta = { fileName: u.file.name, contentType: check.contentType, size: u.file.size }
  patch(u.id, { status: 'uploading', progress: 0, error: undefined })
  try {
    const param = { id: u.tripId, bookingId: u.bookingId }
    const link = await (
      await api.trips[':id'].bookings[':bookingId'].attachments.upload.$post({ param, json: { id: u.id, ...meta } })
    ).json()
    await putWithProgress(link.url, u.file, check.contentType, (p) => patch(u.id, { progress: p }))
    await api.trips[':id'].bookings[':bookingId'].attachments[':attachmentId'].confirm.$post({
      param: { ...param, attachmentId: u.id },
      json: meta,
    })
    change(uploads.filter((x) => x.id !== u.id))
    return true
  } catch (e) {
    const text = e instanceof ApiRequestError ? fileErrorText(e) : "Couldn't reach file storage. Check your connection."
    if (text === STORAGE_NOT_SET_UP) toast(STORAGE_NOT_SET_UP)
    patch(u.id, { status: 'failed', error: text })
    return false
  } finally {
    // The confirmed file bumped the trip revision; the sync brings it (spec 0011, AC-14).
    requestSync()
  }
}

/**
 * Uploads picked files to a saved booking one by one (AC-8). Resolves once
 * every file is done; failed ones stay in the store with their reason.
 */
export async function uploadAll(
  queryClient: QueryClient,
  tripId: string,
  bookingId: string,
  picked: readonly PickedFile[],
): Promise<{ failed: number }> {
  const added: Upload[] = picked.map((p) => ({
    id: p.id,
    tripId,
    bookingId,
    file: p.file,
    status: 'uploading',
    progress: 0,
  }))
  change([...uploads.filter((u) => !added.some((a) => a.id === u.id)), ...added])
  let failed = 0
  for (const u of added) if (!(await runUpload(queryClient, u))) failed++
  return { failed }
}

export function retryUpload(queryClient: QueryClient, id: string): void {
  const u = uploads.find((x) => x.id === id)
  if (u && u.status === 'failed') void runUpload(queryClient, u)
}

/** Drops a failed file from the device list. Nothing was recorded for it on the server. */
export function removeUpload(id: string): void {
  change(uploads.filter((u) => u.id !== id))
}

/** Drops every pending file of a booking, e.g. once it is deleted. */
export function forgetUploads(bookingId: string): void {
  change(uploads.filter((u) => u.bookingId !== bookingId))
}

/** Deletes a file for everyone; it leaves the booking at once (AC-9). Already gone counts as done. */
export function useDeleteAttachment(tripId: string) {
  const queryClient = useQueryClient()
  const key = ['bookings', tripId]
  return useMutation({
    mutationKey: ['bookings', tripId, 'delete-file'],
    mutationFn: async (attachmentId: string) => {
      try {
        await api.trips[':id'].attachments[':attachmentId'].$delete({ param: { id: tripId, attachmentId } })
      } catch (e) {
        if (!(e instanceof ApiRequestError && e.status === 404)) throw e
      }
    },
    onMutate: async (attachmentId) => {
      await queryClient.cancelQueries({ queryKey: key })
      const before = queryClient.getQueryData<BookingView[]>(key)
      queryClient.setQueryData<BookingView[]>(key, (old) =>
        old?.map((b) => ({ ...b, attachments: b.attachments.filter((a) => a.id !== attachmentId) })),
      )
      return { before }
    },
    onError: (e, _id, ctx) => {
      if (ctx?.before) queryClient.setQueryData(key, ctx.before)
      toast(fileErrorText(e))
    },
    onSettled: () => requestSync(),
  })
}
