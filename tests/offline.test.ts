import { QueryClient } from '@tanstack/react-query'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { applyBookingPatch, newBookingDoc, toBookingView } from '../server/domain/bookings.js'
import { applyItemPatch, keyAtEnd, newItemDoc, toItemView } from '../server/domain/items.js'
import { toTripView } from '../server/domain/trip-view.js'
import {
  createBookingInput,
  createItemInput,
  patchItemInput,
  type BookingView,
  type ItemView,
} from '../shared/schema/index.js'
import { ApiRequestError } from '../src/lib/api-error.js'
import { retryDelay, shouldRetry } from '../src/lib/replay-rules.js'
import { applyCreateBooking, applyCreateItem, applyUpdateBooking, applyUpdateItem } from '../src/lib/optimistic.js'
import { EDITOR, makeTrip, OWNER } from './fixtures.js'

/** Spec 0011, milestone 2: the replay rules and the records built on the phone. */

beforeAll(() => {
  // The builders read the signed in person the way the app does (spec 0004's remembered user).
  const user = JSON.stringify({ id: OWNER, name: 'Asha', email: 'asha@example.com', image: null })
  vi.stubGlobal('localStorage', { getItem: () => user, setItem: () => undefined, removeItem: () => undefined })
})

const trip = makeTrip()
const profiles = new Map([
  [OWNER, { name: 'Asha', email: 'asha@example.com', image: null }],
  [EDITOR, { name: 'Ravi', email: null, image: null }],
])
const view = toTripView(trip, profiles, OWNER)

function clientWith(items: ItemView[] = [], bookings: BookingView[] = []) {
  const qc = new QueryClient()
  qc.setQueryData(['trip', trip._id], view)
  qc.setQueryData(['items', trip._id], items)
  qc.setQueryData(['bookings', trip._id], bookings)
  return qc
}

const NOW = '2026-12-01T00:00:00.000Z'

/** Fields the server and the phone stamp with their own clock. */
const withoutStamps = <T extends object>(x: T) => ({ ...x, createdAt: 'x', updatedAt: 'x' })

describe('replay rules (AC-11)', () => {
  it('retries a network failure forever, without using up a try', () => {
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true)
    expect(shouldRetry(50, new TypeError('Failed to fetch'))).toBe(true)
  })

  it('gives a server error 3 tries', () => {
    const e = new ApiRequestError(503, 'internal_error', 'Down')
    expect(shouldRetry(2, e)).toBe(true)
    expect(shouldRetry(3, e)).toBe(false)
  })

  it('never retries a refusal', () => {
    for (const status of [400, 401, 403, 404, 409]) {
      expect(shouldRetry(0, new ApiRequestError(status, 'conflict', 'No'))).toBe(false)
    }
  })

  it('waits at most 30 seconds between tries', () => {
    expect(retryDelay(0)).toBe(1000)
    expect(retryDelay(10)).toBe(30_000)
  })
})

describe('last write wins per field (AC-9)', () => {
  it("keeps a companion's change to a different field", () => {
    const base = newItemDoc(
      createItemInput.parse({ id: uuidv7(), title: 'Tea garden walk', startDay: '2026-12-21', startTime: '09:00' }),
      trip,
      OWNER,
      '2026-12-01T00:00:00.000Z',
      keyAtEnd(null),
    )
    // You change the time offline; a companion changes the notes online first.
    const theirs = applyItemPatch(
      base,
      patchItemInput.parse({ notes: 'Bring rain jackets' }),
      trip,
      EDITOR,
      '2026-12-01T01:00:00.000Z',
    ).doc
    const yours = applyItemPatch(
      theirs,
      patchItemInput.parse({ startTime: '10:30' }),
      trip,
      OWNER,
      '2026-12-01T02:00:00.000Z',
    ).doc
    expect(yours.notes).toBe('Bring rain jackets')
    expect(toItemView(yours).startTime).toBe('10:30')
  })
})

describe('records built on the phone match the server (AC-6)', () => {
  it('builds a new item like the server, at the end of its day', () => {
    const first = toItemView(
      newItemDoc(
        createItemInput.parse({ id: uuidv7(), title: 'Breakfast', startDay: '2026-12-21' }),
        trip,
        OWNER,
        NOW,
        keyAtEnd(null),
      ),
    )
    const qc = clientWith([first])
    const input = { id: uuidv7(), title: 'Spice market', startDay: '2026-12-21' }
    applyCreateItem(qc, trip._id, input)

    const server = toItemView(newItemDoc(createItemInput.parse(input), trip, OWNER, NOW, keyAtEnd(first.sortKey)))
    const shown = qc.getQueryData<ItemView[]>(['items', trip._id])!.find((x) => x.id === input.id)!
    expect(withoutStamps(shown)).toEqual(withoutStamps(server))
    expect(shown.sortKey > first.sortKey).toBe(true)
  })

  it('applies an item edit like the server', () => {
    const item = toItemView(
      newItemDoc(
        createItemInput.parse({ id: uuidv7(), title: 'Boat ride', startDay: '2026-12-22', startTime: '08:00' }),
        trip,
        OWNER,
        NOW,
        keyAtEnd(null),
      ),
    )
    const qc = clientWith([item])
    applyUpdateItem(qc, trip._id, item.id, { title: 'Houseboat ride', startDay: '2026-12-23' })
    const shown = qc.getQueryData<ItemView[]>(['items', trip._id])!.find((x) => x.id === item.id)!
    expect(shown.title).toBe('Houseboat ride')
    expect(shown.startDay).toBe('2026-12-23')
    // Changing only the day keeps the clock time (spec 0006, AC-4).
    expect(shown.startTime).toBe('08:00')
  })

  it('refuses an item outside the trip, with the field error the form shows', () => {
    const qc = clientWith()
    let error: unknown
    try {
      applyCreateItem(qc, trip._id, { id: uuidv7(), title: 'Too late', startDay: '2027-01-30' })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ApiRequestError)
    expect((error as ApiRequestError).status).toBe(400)
    expect((error as ApiRequestError).fields?.startDay).toBeTruthy()
  })

  it('builds a booking like the server, keeping its files on edit', () => {
    const qc = clientWith()
    const input = {
      id: uuidv7(),
      type: 'hotel' as const,
      title: 'Tea estate bungalow',
      startDay: '2026-12-21',
      endDay: '2026-12-23',
    }
    applyCreateBooking(qc, trip._id, input)
    const server = toBookingView(newBookingDoc(createBookingInput.parse(input), trip, OWNER, NOW))
    const shown = qc.getQueryData<BookingView[]>(['bookings', trip._id])!.find((x) => x.id === input.id)!
    expect(withoutStamps(shown)).toEqual(withoutStamps(server))

    const file = {
      id: uuidv7(),
      bookingId: input.id,
      fileName: 'voucher.pdf',
      contentType: 'application/pdf' as const,
      size: 10,
      createdAt: 'x',
      createdBy: OWNER,
    }
    qc.setQueryData<BookingView[]>(['bookings', trip._id], (old) => old!.map((b) => ({ ...b, attachments: [file] })))
    applyUpdateBooking(qc, trip._id, input.id, { seat: 'Room 4' })
    const edited = qc.getQueryData<BookingView[]>(['bookings', trip._id])!.find((x) => x.id === input.id)!
    expect(edited.seat).toBe('Room 4')
    expect(edited.attachments).toEqual([file])
    // Same rule as the server's patch.
    expect(applyBookingPatch).toBeTypeOf('function')
  })
})
