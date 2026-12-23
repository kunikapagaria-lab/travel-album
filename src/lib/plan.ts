import {
  createItemInput,
  type BookingView,
  type Category,
  type CreateItemInput,
  type ItemView,
  type PatchItemInput,
  type PlaceInput,
  travelMinutesFromText,
} from '../../shared/schema/index.js'
import { sortKeyBetween } from '../../shared/order.js'
import { compareTimeline, dayRange, daysBetween, formatDayLabel, type TimelineEntry } from '../../shared/time.js'

/**
 * Pure helpers behind the Plan tab (spec 0006). Kept out of the components so
 * tests can import them.
 */

/** One row in a day: the item, and which day of its span this is (null on its first day). */
export interface PlanEntry {
  item: ItemView
  /** "Day 2 of 3" on a later day of a multi day item. */
  part: { n: number; of: number } | null
}

/**
 * One day of a booking in the Plan (spec 0007, AC-11): read only, with the
 * day's own label ("Check in · Taj", "Staying at Taj", "Drop off · Zoomcar")
 * and time.
 */
export interface BookingPlanRow {
  booking: BookingView
  day: string
  title: string
  /** The moment shown and ordered by on this day, or null. */
  at: string | null
  /** "Day 2/3" on a later day of a multi day booking that is not a hotel or car rental. */
  part: { n: number; of: number } | null
  /** A later day without its own time: shown first, like a continuing item. */
  continuing: boolean
  /** A day in the middle of a stay or rental. */
  allDay: boolean
}

/** Every day row of one booking, with the AC-11 labels. */
export function bookingPlanRows(b: BookingView): BookingPlanRow[] {
  const days = dayRange(b.startDay, b.endDay ?? b.startDay)
  const of = days.length
  const hotelName = b.from?.name || b.title
  return days.map((day, i) => {
    const first = i === 0
    const last = i === of - 1 && !first
    const row = { booking: b, day, part: null, continuing: false, allDay: false }
    if (b.type === 'hotel' || b.type === 'car_rental') {
      const name = b.type === 'hotel' ? hotelName : b.title
      const [start, middle, end] =
        b.type === 'hotel'
          ? ['Check in · ', 'Staying at ', 'Check out · ']
          : ['Pickup · ', 'Car rental · ', 'Drop off · ']
      if (first) return { ...row, title: start + name, at: b.startAt }
      if (last) return { ...row, title: end + name, at: b.endAt, continuing: b.endAt === null }
      return { ...row, title: middle + name, at: null, continuing: true, allDay: true }
    }
    if (first) return { ...row, title: b.title, at: b.startAt }
    return { ...row, title: b.title, at: null, part: { n: i + 1, of }, continuing: true }
  })
}

export interface PlanDay {
  day: string
  /** 1 based position in the trip. */
  number: number
  /** Multi day items that started on an earlier day, shown first. */
  continuing: PlanEntry[]
  /** Items starting this day, timed first by time, then untimed by order (AC-2). */
  timed: ItemView[]
  untimed: ItemView[]
  /** Booking rows on later days without a time, shown with the continuing items (AC-11). */
  continuingBookings: BookingPlanRow[]
  /** Booking rows with a time this day, merged with timed items by time. */
  timedBookings: BookingPlanRow[]
  /** Booking rows without a time, after the untimed items (spec 0002 timeline order). */
  untimedBookings: BookingPlanRow[]
}

export interface PlanLayout {
  days: PlanDay[]
  notScheduled: ItemView[]
}

const timeline = (a: ItemView, b: ItemView) =>
  compareTimeline({ ...a, _id: a.id, kind: 'item' }, { ...b, _id: b.id, kind: 'item' })

/** A booking row as a timeline entry, for compareTimeline. */
export const bookingEntry = (r: BookingPlanRow): TimelineEntry => ({
  _id: r.booking.id,
  kind: 'booking',
  startAt: r.at,
})
const bookingTimeline = (a: BookingPlanRow, b: BookingPlanRow) => compareTimeline(bookingEntry(a), bookingEntry(b))

/** A timed row of a day: an item or a booking, in one list ordered by time. */
export type TimedRow = { kind: 'item'; item: ItemView } | { kind: 'booking'; row: BookingPlanRow }

/** Timed items and timed booking rows of a day in one time ordered list (spec 0002 compareTimeline). */
export function timedRows(d: { timed: readonly ItemView[]; timedBookings: readonly BookingPlanRow[] }): TimedRow[] {
  const entry = (r: TimedRow): TimelineEntry =>
    r.kind === 'item' ? { ...r.item, _id: r.item.id, kind: 'item' } : bookingEntry(r.row)
  return [
    ...d.timed.map((item): TimedRow => ({ kind: 'item', item })),
    ...d.timedBookings.map((row): TimedRow => ({ kind: 'booking', row })),
  ].sort((a, b) => compareTimeline(entry(a), entry(b)))
}

/**
 * Lays out every trip date with its items (AC-1, AC-2) and the bookings whose
 * dates touch the trip (spec 0007, AC-11). Anything outside the dates is left out.
 */
export function layoutPlan(
  trip: { startDay: string; endDay: string },
  items: readonly ItemView[],
  bookings: readonly BookingView[] = [],
): PlanLayout {
  const days = dayRange(trip.startDay, trip.endDay)
  const byDay = new Map<string, PlanDay>(
    days.map((day, i) => [
      day,
      {
        day,
        number: i + 1,
        continuing: [],
        timed: [],
        untimed: [],
        continuingBookings: [],
        timedBookings: [],
        untimedBookings: [],
      },
    ]),
  )

  for (const b of bookings) {
    for (const row of bookingPlanRows(b)) {
      const d = byDay.get(row.day)
      if (!d) continue
      if (row.continuing) d.continuingBookings.push(row)
      else if (row.at) d.timedBookings.push(row)
      else d.untimedBookings.push(row)
    }
  }
  const notScheduled: ItemView[] = []

  for (const item of items) {
    if (item.startDay === null) {
      notScheduled.push(item)
      continue
    }
    const first = byDay.get(item.startDay)
    if (first) (item.startAt ? first.timed : first.untimed).push(item)
    if (item.endDay) {
      const of = daysBetween(item.startDay, item.endDay) + 1
      for (let n = 2; n <= of; n++) {
        const later = byDay.get(dayRange(item.startDay, item.endDay)[n - 1]!)
        later?.continuing.push({ item, part: { n, of } })
      }
    }
  }

  for (const d of byDay.values()) {
    d.timed.sort(timeline)
    d.untimed.sort(timeline)
    d.continuing.sort((a, b) => timeline(a.item, b.item))
    d.timedBookings.sort(bookingTimeline)
    d.untimedBookings.sort(bookingTimeline)
    d.continuingBookings.sort((a, b) =>
      a.booking.startDay < b.booking.startDay
        ? -1
        : a.booking.startDay > b.booking.startDay
          ? 1
          : bookingTimeline(a, b),
    )
  }
  notScheduled.sort(timeline)
  return { days: [...byDay.values()], notScheduled }
}

/** "Day 3 · Sat 13 Dec" */
export const dayHeading = (d: Pick<PlanDay, 'day' | 'number'>) => `Day ${d.number} · ${formatDayLabel(d.day)}`

/** The id of a day's section, for the day chips to jump to. */
export const daySectionId = (day: string | null) => (day ? `plan-day-${day}` : 'plan-not-scheduled')

/** "INR 1,500" or "USD 12.50": the rough cost with the trip's currency code (AC-10). */
export function formatCost(amount: string, currency: string): string {
  const whole = amount.endsWith('.00')
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    })
      .format(Number(amount))
      .replace(/ /g, ' ')
  } catch {
    return `${currency} ${amount}`
  }
}

/** The category of an item, or null when it has none or it was removed (spec 0002 value sourcing). */
export const categoryOf = (categories: readonly Category[], id: string | null) =>
  (id && categories.find((c) => c.id === id)) || null

/* The item sheet's form. Every value is a string while typing; empty means not set. */

export interface ItemFormValues {
  title: string
  categoryId: string
  /** '' means Not scheduled. */
  startDay: string
  multiDay: boolean
  endDay: string
  startTime: string
  /** Spec 0010, AC-17: on the last day; needs a start time. */
  endTime: string
  placeName: string
  placeAddress: string
  mapsUrl: string
  notes: string
  publicTip: string
  cost: string
  /** Minutes to get there, for the leave by reminder (spec 0012, AC-12). */
  travelMinutes: string
}

export function emptyForm(day: string | null): ItemFormValues {
  return {
    title: '',
    categoryId: '',
    startDay: day ?? '',
    multiDay: false,
    endDay: '',
    startTime: '',
    endTime: '',
    placeName: '',
    placeAddress: '',
    mapsUrl: '',
    notes: '',
    publicTip: '',
    cost: '',
    travelMinutes: '',
  }
}

export function formFromItem(item: ItemView): ItemFormValues {
  return {
    title: item.title,
    categoryId: item.categoryId ?? '',
    startDay: item.startDay ?? '',
    multiDay: item.endDay !== null,
    endDay: item.endDay ?? '',
    startTime: item.startTime ?? '',
    endTime: item.endTime ?? '',
    placeName: item.place?.name ?? '',
    placeAddress: item.place?.address ?? '',
    mapsUrl: item.place?.mapsUrl ?? '',
    notes: item.notes,
    publicTip: item.publicTip ?? '',
    cost: item.estimatedCost ?? '',
    travelMinutes: item.travelMinutes === null || item.travelMinutes === undefined ? '' : String(item.travelMinutes),
  }
}

type ItemFields = Required<Omit<PatchItemInput, never>>

/** The form as API fields. A place with only an address or link keeps an empty name, so the schema asks for one. */
export function fieldsFromForm(v: ItemFormValues): ItemFields {
  const day = v.startDay || null
  const hasPlace = v.placeName.trim() || v.placeAddress.trim() || v.mapsUrl.trim()
  const place: PlaceInput | null = hasPlace
    ? {
        name: v.placeName,
        ...(v.placeAddress.trim() ? { address: v.placeAddress } : {}),
        ...(v.mapsUrl.trim() ? { mapsUrl: v.mapsUrl } : {}),
      }
    : null
  return {
    title: v.title,
    categoryId: v.categoryId || null,
    startDay: day,
    endDay: day && v.multiDay && v.endDay ? v.endDay : null,
    startTime: day && v.startTime ? v.startTime : null,
    endTime: day && v.startTime && v.endTime ? v.endTime : null,
    place,
    notes: v.notes,
    publicTip: v.publicTip.trim() ? v.publicTip : null,
    estimatedCost: v.cost.trim() ? v.cost.trim() : null,
    travelMinutes: travelMinutesFromText(v.travelMinutes),
  }
}

/** Only the fields that changed since the sheet opened (AC-4). */
export function changedItemFields(before: ItemFormValues, after: ItemFormValues): PatchItemInput {
  const a = fieldsFromForm(before)
  const b = fieldsFromForm(after)
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(b) as (keyof ItemFields)[]) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k]
  }
  // A cost typed as "1500" for a stored "1500.00" is not a change.
  if (
    'estimatedCost' in out &&
    a.estimatedCost &&
    b.estimatedCost &&
    Number(a.estimatedCost) === Number(b.estimatedCost)
  ) {
    delete out.estimatedCost
  }
  return out as PatchItemInput
}

/** The create body that puts a deleted item back exactly as it was (AC-5). */
export function restoreInput(item: ItemView): CreateItemInput {
  return {
    id: item.id,
    title: item.title,
    categoryId: item.categoryId,
    startDay: item.startDay,
    endDay: item.endDay,
    startTime: item.startTime,
    endTime: item.endTime,
    place: item.place ? { name: item.place.name, address: item.place.address, mapsUrl: item.place.mapsUrl } : null,
    notes: item.notes,
    publicTip: item.publicTip,
    estimatedCost: item.estimatedCost,
    travelMinutes: item.travelMinutes ?? null,
    sortKey: item.sortKey,
  }
}

/** One place an item can be moved to: a day of the trip, or null for Not scheduled (Ideas). */
export interface MoveTarget {
  day: string | null
  /** "Day 3 · Sat 13 Dec", or "Not scheduled". */
  label: string
  /** The day the item is on now. */
  current: boolean
  /** A several day item must still end inside the trip. */
  fits: boolean
}

/**
 * Where an item can be moved to (the Move to another day sheet). Moving only changes the first day: the server keeps
 * the clock time and the length of a several day item, and clears the time when it goes to Not scheduled. Bookings
 * are not items and never come here.
 */
export function moveTargets(item: ItemView, tripStart: string, tripEnd: string): MoveTarget[] {
  const length = item.startDay && item.endDay ? daysBetween(item.startDay, item.endDay) : 0
  const days = dayRange(tripStart, tripEnd).map((day, i): MoveTarget => ({
    day,
    label: `Day ${i + 1} · ${formatDayLabel(day)}`,
    current: day === item.startDay,
    fits: daysBetween(day, tripEnd) >= length,
  }))
  return [...days, { day: null, label: 'Not scheduled', current: item.startDay === null, fits: true }]
}

/** The patch that puts an item back where it was: day, last day and clock times (the Undo of a move). */
export function backToPlace(item: ItemView): PatchItemInput {
  return { startDay: item.startDay, endDay: item.endDay, startTime: item.startTime, endTime: item.endTime }
}

/** The neighbours an item lands between after a drag, as ids for the move call (AC-6). */
export function neighboursAfterMove(
  order: readonly ItemView[],
  movedId: string,
): { beforeId: string | null; afterId: string | null } {
  const i = order.findIndex((x) => x.id === movedId)
  return { beforeId: order[i - 1]?.id ?? null, afterId: order[i + 1]?.id ?? null }
}

/** A key that shows the dragged item in its new place until the server answers. Null if the cache is out of order. */
export function optimisticKey(order: readonly ItemView[], movedId: string): string | null {
  const i = order.findIndex((x) => x.id === movedId)
  const before = order[i - 1]?.sortKey ?? null
  const after = order[i + 1]?.sortKey ?? null
  // The library does not always refuse keys in the wrong order, so check first.
  if (before !== null && after !== null && before >= after) return null
  try {
    return sortKeyBetween(before, after)
  } catch {
    return null
  }
}

/** Server field errors keyed for the sheet ("place.mapsUrl", "startTime"). */
export function sheetFieldErrors(fields: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(fields ?? {})) {
    const key = k === 'startAt' ? 'startTime' : k === 'endAt' ? 'endTime' : k === 'sortKey' ? '_' : k
    out[key] ??= v
  }
  return out
}

const CHECK_ID = '00000000-0000-4000-8000-000000000000'

/** Checks the form with the same schema the server uses. Returns errors by field, empty when fine (AC-12). */
export function checkItemForm(v: ItemFormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  if (v.multiDay && v.startDay && !v.endDay) errors.endDay = 'Pick the last day'
  // A one day item cannot end before it starts (spec 0010, AC-17). Clock strings compare in order.
  if (v.startDay && v.startTime && v.endTime && !(v.multiDay && v.endDay) && v.endTime < v.startTime) {
    errors.endTime = 'End time must not be before the start time'
  }
  const parsed = createItemInput.safeParse({ id: CHECK_ID, ...fieldsFromForm(v) })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[issue.path.join('.') || '_'] ??= issue.message
  }
  return errors
}
