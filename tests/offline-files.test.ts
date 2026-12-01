import { describe, expect, it } from 'vitest'
import type { AttachmentView, BookingView } from '../shared/schema/index.js'
import {
  attachmentIds,
  downloadQueue,
  fileMark,
  keepUntilFor,
  pastCleanup,
  viewerKind,
  wantsFiles,
} from '../src/lib/offline-file-rules.js'

/** Spec 0011, milestone 4: ticket files saved on the phone (AC-17 to AC-20). */

const TODAY = '2026-12-01'

const file = (id: string, contentType: AttachmentView['contentType'] = 'application/pdf'): AttachmentView => ({
  id,
  bookingId: 'b',
  fileName: `${id}.pdf`,
  contentType,
  size: 1000,
  createdAt: '2026-11-01T00:00:00.000Z',
  createdBy: 'u1',
})

const booking = (id: string, attachments: AttachmentView[]) => ({ id, attachments }) as unknown as BookingView

describe('wantsFiles', () => {
  it('takes ongoing trips (AC-17)', () => {
    expect(wantsFiles({ startDay: '2026-11-28', endDay: '2026-12-03' }, TODAY)).toBe(true)
  })
  it('takes a trip ending today', () => {
    expect(wantsFiles({ startDay: '2026-11-25', endDay: TODAY }, TODAY)).toBe(true)
  })
  it('takes a trip starting exactly 30 days from now, but not 31', () => {
    expect(wantsFiles({ startDay: '2026-12-31', endDay: '2027-01-05' }, TODAY)).toBe(true)
    expect(wantsFiles({ startDay: '2027-01-01', endDay: '2027-01-05' }, TODAY)).toBe(false)
  })
  it('skips a trip that already ended', () => {
    expect(wantsFiles({ startDay: '2026-11-20', endDay: '2026-11-30' }, TODAY)).toBe(false)
  })
})

describe('keepUntilFor and pastCleanup (AC-20)', () => {
  it('keeps files until 7 days after the last day', () => {
    expect(keepUntilFor('2026-11-24')).toBe(TODAY)
    expect(pastCleanup('2026-11-24', TODAY)).toBe(false)
    expect(pastCleanup('2026-11-23', TODAY)).toBe(true)
  })
  it('moves with the trip dates', () => {
    expect(keepUntilFor('2026-12-10')).toBe('2026-12-17')
  })
})

describe('downloadQueue', () => {
  const trips = [
    { id: 'far', startDay: '2026-12-20', endDay: '2026-12-25' },
    { id: 'near', startDay: '2026-12-05', endDay: '2026-12-08' },
    { id: 'later', startDay: '2027-03-01', endDay: '2027-03-05' },
    { id: 'nobookings', startDay: '2026-12-02', endDay: '2026-12-03' },
  ]
  const bookings: Record<string, BookingView[]> = {
    far: [booking('b1', [file('f1')])],
    near: [booking('b2', [file('n1'), file('n2')]), booking('b3', [])],
    later: [booking('b4', [file('l1')])],
  }

  it('lists files of wanted trips, nearest trip first, skipping saved ones and trips without bookings (AC-17)', () => {
    const jobs = downloadQueue(trips, (id) => bookings[id], new Set(['n2']), TODAY)
    expect(jobs.map((j) => j.attachment.id)).toEqual(['n1', 'f1'])
    expect(jobs[0]).toMatchObject({ tripId: 'near', bookingId: 'b2', keepUntil: '2026-12-15' })
  })

  it('collects attachment ids per trip, so deleted files can be removed (AC-20)', () => {
    expect([...attachmentIds(bookings.near)]).toEqual(['n1', 'n2'])
  })
})

describe('fileMark (AC-18)', () => {
  it('shows saved whether online or not', () => {
    expect(fileMark('saved', { online: true, pastCleanup: false })).toBe('saved')
    expect(fileMark('saved', { online: false, pastCleanup: false })).toBe('saved')
  })
  it('shows not saved for a failed or skipped download, or a trip past cleanup', () => {
    expect(fileMark('failed', { online: true, pastCleanup: false })).toBe('not-saved')
    expect(fileMark('skipped', { online: true, pastCleanup: false })).toBe('not-saved')
    expect(fileMark(undefined, { online: true, pastCleanup: true })).toBe('not-saved')
  })
  it('says nothing online for a file not due yet', () => {
    expect(fileMark(undefined, { online: true, pastCleanup: false })).toBeNull()
  })
  it('says not available offline for any file not on the phone', () => {
    expect(fileMark(undefined, { online: false, pastCleanup: false })).toBe('unavailable')
    expect(fileMark('failed', { online: false, pastCleanup: false })).toBe('unavailable')
  })
})

describe('viewerKind (AC-17)', () => {
  it('shows images and PDFs in the app, anything else as a download', () => {
    expect(viewerKind('image/jpeg')).toBe('image')
    expect(viewerKind('image/heic')).toBe('image')
    expect(viewerKind('application/pdf')).toBe('pdf')
    expect(viewerKind('text/plain')).toBe('download')
  })
})
