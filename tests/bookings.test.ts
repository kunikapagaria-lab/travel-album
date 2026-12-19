import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { createBookingInput, patchBookingInput, type BookingDoc, type BookingView } from '../shared/schema/index.js'
import { istMoment } from '../shared/time.js'
import { applyBookingPatch, newBookingDoc, toBookingView } from '../server/domain/bookings.js'
import { ApiError } from '../server/errors.js'
import {
  changedBookingFormFields,
  checkBookingForm,
  emptyBookingForm,
  formFromBooking,
  groupBookings,
  routeTitle,
  ticketFields,
  withRouteTitle,
} from '../src/lib/booking-rules.js'
import { bookingPlanRows, layoutPlan, timedRows } from '../src/lib/plan.js'
import { EDITOR, makeBooking, makeItem, makeTrip, OWNER, STRANGER } from './fixtures.js'

const NOW = '2026-12-01T05:00:00.000Z'
const trip = makeTrip() // 20 to 25 Dec 2026, OWNER and EDITOR
const view = (over: Partial<BookingDoc> = {}): BookingView => toBookingView(makeBooking(trip, over))

const errorFields = (fn: () => unknown): Record<string, string> => {
  try {
    fn()
  } catch (e) {
    if (e instanceof ApiError) return e.fields ?? {}
    throw e
  }
  throw new Error('expected an ApiError')
}

const create = (over: Record<string, unknown> = {}) =>
  createBookingInput.parse({ id: uuidv7(), type: 'flight', title: 'BLR to GOI', startDay: '2026-12-20', ...over })

describe('booking input schemas (AC-3, AC-4)', () => {
  it('accepts each type with its own detail fields', () => {
    expect(create({ details: { airline: 'IndiGo', fromTerminal: 'T1' } }).details).toEqual({
      airline: 'IndiGo',
      fromTerminal: 'T1',
    })
    expect(create({ type: 'train', details: { coach: 'B2' } }).details).toEqual({ coach: 'B2' })
    expect(create({ type: 'hotel', details: { guests: 2 } }).details).toEqual({ guests: 2 })
    expect(create({ type: 'event', details: { venue: 'Vagator' } }).details).toEqual({ venue: 'Vagator' })
    // Another type's fields are dropped, never stored.
    expect(create({ type: 'bus', details: { airline: 'IndiGo' } }).details).toEqual({})
  })

  it('needs a title and a start day; caps short fields and notes', () => {
    expect(
      createBookingInput.safeParse({ id: uuidv7(), type: 'flight', title: ' ', startDay: '2026-12-20' }).success,
    ).toBe(false)
    expect(createBookingInput.safeParse({ id: uuidv7(), type: 'flight', title: 'X' }).success).toBe(false)
    expect(() => create({ seat: 'x'.repeat(61) })).toThrow()
    expect(() => create({ notes: 'x'.repeat(5001) })).toThrow()
    expect(() => create({ title: 'x'.repeat(121) })).toThrow()
  })

  it('checks hotel guests are 1 to 20 whole', () => {
    for (const guests of [0, 21, 1.5]) expect(() => create({ type: 'hotel', details: { guests } })).toThrow()
  })

  it('normalizes the price to canonical money', () => {
    expect(create({ price: '4500' }).price).toBe('4500.00')
    expect(() => create({ price: '45.123' })).toThrow()
  })

  it('keeps the end after the start (AC-4)', () => {
    expect(() => create({ endDay: '2026-12-20' })).toThrow('The end day must be after the start day')
    expect(() => create({ endTime: '10:00' })).toThrow('Add a start time before an end time')
    expect(() => create({ startTime: '10:00', endTime: '09:00' })).toThrow(
      "The end time can't be before the start time",
    )
    // On a later day, an earlier clock time is fine (an overnight train).
    expect(create({ startTime: '22:00', endDay: '2026-12-21', endTime: '06:00' }).endTime).toBe('06:00')
  })

  it('a patch never carries the type and needs at least one field', () => {
    expect(patchBookingInput.safeParse({}).success).toBe(false)
    expect(patchBookingInput.parse({ type: 'hotel', seat: '1A' })).toEqual({ seat: '1A' })
  })
})

describe('newBookingDoc (AC-3, AC-5)', () => {
  it('composes India times on the start and end day and stores only filled details', () => {
    const doc = newBookingDoc(
      create({ startTime: '22:00', endDay: '2026-12-21', endTime: '06:00', details: { airline: 'IndiGo', gate: ' ' } }),
      trip,
      OWNER,
      NOW,
    )
    expect(doc.startAt).toBe(istMoment('2026-12-20', '22:00'))
    expect(doc.endAt).toBe(istMoment('2026-12-21', '06:00'))
    expect(doc.details).toEqual({ airline: 'IndiGo' })
    expect(doc.createdBy).toBe(OWNER)
  })

  it('defaults travellers to every member and drops non members', () => {
    expect(newBookingDoc(create(), trip, OWNER, NOW).travellerIds).toEqual([OWNER, EDITOR])
    expect(newBookingDoc(create({ travellerIds: [EDITOR, STRANGER] }), trip, OWNER, NOW).travellerIds).toEqual([EDITOR])
    expect(newBookingDoc(create({ travellerIds: [STRANGER] }), trip, OWNER, NOW).travellerIds).toEqual([OWNER, EDITOR])
  })

  it('allows a start day outside the trip (AC-4)', () => {
    expect(newBookingDoc(create({ startDay: '2026-12-19' }), trip, OWNER, NOW).startDay).toBe('2026-12-19')
  })
})

describe('applyBookingPatch (AC-6)', () => {
  const old = makeBooking(trip, {
    startDay: '2026-12-20',
    startAt: istMoment('2026-12-20', '09:00'),
    endAt: istMoment('2026-12-20', '11:00'),
  })
  const patch = (p: Record<string, unknown>) => applyBookingPatch(old, patchBookingInput.parse(p), trip, EDITOR, NOW)

  it('changing only the day keeps both clock times', () => {
    const doc = patch({ startDay: '2026-12-22' })
    expect(doc.startAt).toBe(istMoment('2026-12-22', '09:00'))
    expect(doc.endAt).toBe(istMoment('2026-12-22', '11:00'))
    expect(doc.updatedBy).toBe(EDITOR)
  })

  it('an end day moves the end time onto it', () => {
    expect(patch({ endDay: '2026-12-21' }).endAt).toBe(istMoment('2026-12-21', '11:00'))
  })

  it('clearing the start time with an end time left is refused next to the end time', () => {
    expect(errorFields(() => patch({ startTime: null }))).toHaveProperty('endTime')
  })

  it('an end time before the start on the same day is refused', () => {
    expect(errorFields(() => patch({ endTime: '08:00' }))).toHaveProperty('endTime')
  })

  it('details are checked against the booking type and keep the type', () => {
    expect(patch({ details: { gate: '12' } }).details).toEqual({ gate: '12' })
    expect(
      errorFields(() =>
        applyBookingPatch(
          makeBooking(trip, { type: 'hotel', details: {} }),
          patchBookingInput.parse({ details: { guests: 40 } }),
          trip,
          OWNER,
          NOW,
        ),
      ),
    ).toHaveProperty(['details.guests'])
  })
})

describe('booking form (AC-4, AC-5, AC-6)', () => {
  it('fills an empty title from the route', () => {
    const v = { ...emptyBookingForm('train', '2026-12-20', [OWNER]), fromName: 'Goa', toName: 'Mumbai' }
    expect(routeTitle(v)).toBe('Goa to Mumbai')
    expect(withRouteTitle(v).title).toBe('Goa to Mumbai')
    expect(routeTitle({ ...v, title: 'Mine' })).toBeNull()
    expect(routeTitle({ ...v, toName: '' })).toBeNull()
    expect(routeTitle({ ...v, type: 'event' })).toBeNull()
  })

  it('shows errors next to the field', () => {
    const v = emptyBookingForm('hotel', '2026-12-20', [OWNER])
    const errors = checkBookingForm({
      ...v,
      travellerIds: [],
      endDay: '2026-12-19',
      details: { guests: 'two' },
      price: '1.234',
    })
    expect(Object.keys(errors).sort()).toEqual(['details.guests', 'endDay', 'price', 'title', 'travellerIds'])
  })

  it('an edit sends only what changed, details as a whole', () => {
    const b = view({ price: '1500.00' })
    const before = formFromBooking(b)
    expect(changedBookingFormFields(before, { ...before, price: '1500' })).toEqual({})
    expect(
      changedBookingFormFields(before, { ...before, seat: '2A', details: { ...before.details, gate: '4' } }),
    ).toEqual({
      seat: '2A',
      details: { airline: 'IndiGo', flightNumber: '6E 123', gate: '4' },
    })
  })

  it('lists seat and filled details with type labels', () => {
    expect(ticketFields(view())).toEqual([
      { label: 'Seat', value: '14C' },
      { label: 'Airline', value: 'IndiGo' },
      { label: 'Flight number', value: '6E 123' },
    ])
  })
})

describe('groupBookings (AC-1, AC-2)', () => {
  const now = new Date('2026-12-20T08:00:00.000Z') // 13:30 India time on the first day
  const past = view({
    title: 'Past',
    startAt: istMoment('2026-12-20', '06:00'),
    endAt: istMoment('2026-12-20', '08:00'),
  })
  const next = view({ title: 'Next', startAt: istMoment('2026-12-20', '18:00'), endAt: null, travellerIds: [EDITOR] })
  const untimed = view({ title: 'Untimed', startDay: '2026-12-22', startAt: null, endAt: null })
  const timedSameDay = view({
    title: 'Timed',
    startDay: '2026-12-22',
    startAt: istMoment('2026-12-22', '09:00'),
    endAt: null,
  })
  const after = view({ title: 'After', startDay: '2026-12-27', startAt: null, endAt: null })

  it('orders by time, untimed at noon, with next up, later, outside and past', () => {
    const g = groupBookings([after, untimed, past, timedSameDay, next], trip, now, null)
    expect(g.nextUp?.title).toBe('Next')
    expect(g.later.map((b) => b.title)).toEqual(['Timed', 'Untimed'])
    expect(g.outside.map((b) => b.title)).toEqual(['After'])
    expect(g.past.map((b) => b.title)).toEqual(['Past'])
  })

  it('Only mine filters, and Next up follows it', () => {
    const g = groupBookings([next, timedSameDay], trip, now, OWNER)
    expect(g.nextUp?.title).toBe('Timed')
    expect(g.total).toBe(2)
  })
})

describe('bookings in the Plan (AC-11)', () => {
  it('a hotel shows check in, staying at and check out', () => {
    const hotel = view({
      type: 'hotel',
      title: 'Goa stay',
      from: { name: 'Taj' },
      to: null,
      startDay: '2026-12-21',
      endDay: '2026-12-24',
      startAt: istMoment('2026-12-21', '14:00'),
      endAt: null,
      details: {},
    })
    expect(bookingPlanRows(hotel).map((r) => [r.day, r.title, r.at !== null])).toEqual([
      ['2026-12-21', 'Check in · Taj', true],
      ['2026-12-22', 'Staying at Taj', false],
      ['2026-12-23', 'Staying at Taj', false],
      ['2026-12-24', 'Check out · Taj', false],
    ])
  })

  it('a car rental shows pickup, car rental and drop off at its end time', () => {
    const car = view({
      type: 'car_rental',
      title: 'Zoomcar',
      startDay: '2026-12-20',
      endDay: '2026-12-22',
      startAt: istMoment('2026-12-20', '09:00'),
      endAt: istMoment('2026-12-22', '18:00'),
      details: {},
    })
    const rows = bookingPlanRows(car)
    expect(rows.map((r) => r.title)).toEqual(['Pickup · Zoomcar', 'Car rental · Zoomcar', 'Drop off · Zoomcar'])
    expect(rows[2]!.at).toBe(istMoment('2026-12-22', '18:00'))
  })

  it('other multi day bookings show Day n/m', () => {
    const train = view({
      type: 'train',
      title: 'Night train',
      startDay: '2026-12-20',
      endDay: '2026-12-21',
      endAt: null,
      details: {},
    })
    expect(bookingPlanRows(train).map((r) => r.part)).toEqual([null, { n: 2, of: 2 }])
  })

  it('merges with items by time and leaves out days outside the trip', () => {
    const lunch = {
      ...toItemViewLike(makeItem(trip, { startDay: '2026-12-20', startAt: istMoment('2026-12-20', '13:00') })),
    }
    const flight = view({ startDay: '2026-12-20', startAt: istMoment('2026-12-20', '09:00'), endAt: null })
    const early = view({ startDay: '2026-12-19', endDay: '2026-12-20', startAt: null, endAt: null })
    const plan = layoutPlan(trip, [lunch], [flight, early])
    const day1 = plan.days[0]!
    expect(timedRows(day1).map((r) => (r.kind === 'item' ? r.item.title : r.row.title))).toEqual([
      'BLR to COK',
      'Tea garden walk',
    ])
    expect(day1.continuingBookings.map((r) => r.part)).toEqual([{ n: 2, of: 2 }])
    expect(plan.days.flatMap((d) => d.timedBookings.concat(d.untimedBookings, d.continuingBookings)).length).toBe(2)
  })
})

function toItemViewLike(doc: ReturnType<typeof makeItem>) {
  const { _id, ...rest } = doc
  return { ...rest, id: _id, startTime: null, endTime: null }
}

describe('ticket files (AC-7, AC-9)', async () => {
  const { checkPickedFile, attachmentTypeOf, formatBytes } = await import('../src/lib/file-rules.js')
  const { inlineDisposition } = await import('../server/storage/disposition.js')
  const { uploadRequestInput } = await import('../shared/schema/index.js')
  const MB = 1024 * 1024

  it('accepts the five file types, up to 10 MB', () => {
    expect(checkPickedFile({ name: 'pass.pdf', type: 'application/pdf', size: 10 * MB })).toEqual({
      ok: true,
      contentType: 'application/pdf',
    })
    expect(checkPickedFile({ name: 'a.png', type: 'image/png', size: 1 }).ok).toBe(true)
    expect(checkPickedFile({ name: 'a.webp', type: 'image/webp', size: 1 }).ok).toBe(true)
  })

  it('refuses a wrong type or a too large file, naming it', () => {
    expect(checkPickedFile({ name: 'page.html', type: 'text/html', size: 10 })).toEqual({
      ok: false,
      error: "page.html isn't a PDF, JPEG, PNG, WebP or HEIC file",
    })
    expect(checkPickedFile({ name: 'big.jpg', type: 'image/jpeg', size: 12 * MB })).toEqual({
      ok: false,
      error: 'big.jpg is over 10 MB',
    })
    expect(checkPickedFile({ name: 'empty.pdf', type: 'application/pdf', size: 0 }).ok).toBe(false)
  })

  it('falls back to the extension only when the browser gives no type', () => {
    expect(attachmentTypeOf({ name: 'IMG_0001.HEIC', type: '' })).toBe('image/heic')
    expect(attachmentTypeOf({ name: 'scan.pdf', type: 'application/octet-stream' })).toBe('application/pdf')
    expect(attachmentTypeOf({ name: 'photo.jpg', type: 'image/jpg' })).toBe('image/jpeg')
    expect(attachmentTypeOf({ name: 'evil.pdf', type: 'text/html' })).toBeNull()
    expect(attachmentTypeOf({ name: 'notes.txt', type: '' })).toBeNull()
  })

  it('the server refuses the same things', () => {
    const ok = { id: uuidv7(), fileName: 'a.pdf', contentType: 'application/pdf', size: 100 }
    expect(uploadRequestInput.safeParse(ok).success).toBe(true)
    expect(uploadRequestInput.safeParse({ ...ok, contentType: 'image/gif' }).success).toBe(false)
    expect(uploadRequestInput.safeParse({ ...ok, size: 10 * MB + 1 }).success).toBe(false)
    expect(uploadRequestInput.safeParse({ ...ok, fileName: 'x'.repeat(201) }).success).toBe(false)
  })

  it('opens inline under the file name, with quotes and non ASCII made safe', () => {
    expect(inlineDisposition('ticket.pdf')).toBe(`inline; filename="ticket.pdf"; filename*=UTF-8''ticket.pdf`)
    expect(inlineDisposition('Voucher "Goa".pdf')).toBe(
      `inline; filename="Voucher _Goa_.pdf"; filename*=UTF-8''Voucher%20%22Goa%22.pdf`,
    )
    expect(inlineDisposition('Café ✈ (1).png')).toBe(
      `inline; filename="Cafe _ (1).png"; filename*=UTF-8''Caf%C3%A9%20%E2%9C%88%20%281%29.png`,
    )
    expect(inlineDisposition('a\\b.pdf')).toBe(`inline; filename="a_b.pdf"; filename*=UTF-8''a%5Cb.pdf`)
  })

  it('shows sizes in plain units', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(820 * 1024)).toBe('820 KB')
    expect(formatBytes(2.4 * MB)).toBe('2.4 MB')
  })
})
