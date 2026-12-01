/**
 * Builds the public share snapshot (spec 0002, AC-5). Pure: no database.
 * Every document first passes through pickPublic (an allowlist from the
 * privacy maps), so this code never even sees a non public field.
 */
import type { Place } from '../../shared/primitives.js'
import { pickPublic, type PublicOptions } from '../../shared/privacy.js'
import {
  bookingPrivacy,
  itemPrivacy,
  tripPrivacy,
  type BookingDoc,
  type BookingType,
  type ItemDoc,
  type TripDoc,
} from '../../shared/schema/index.js'
import { compareTimeline, dayRange, type TimelineEntry } from '../../shared/time.js'

export type PublicEntry =
  | {
      kind: 'item'
      title: string
      category?: string
      startDay: string
      endDay?: string
      startAt?: string
      endAt?: string
      placeName?: string
      publicTip?: string
      estimatedCost?: string
    }
  | {
      kind: 'booking'
      type: BookingType
      startDay: string
      endDay?: string
      startAt?: string
      endAt?: string
      fromName?: string
      toName?: string
    }

export interface PublicItinerary {
  trip: { name: string; destinations: string[]; startDay: string; endDay: string; cover: string }
  days: { day: string; title?: string; entries: PublicEntry[] }[]
  currency?: string
}

export interface PublishOptions {
  hiddenItemIds: readonly string[]
  hiddenBookingIds: readonly string[]
  showCosts: boolean
}

type PublicTrip = Partial<Pick<TripDoc, 'name' | 'destinations' | 'startDay' | 'endDay' | 'cover' | 'currency' | 'categories'>> & {
  days?: Record<string, { title?: string }>
}
type PublicItem = Partial<Omit<ItemDoc, 'place'>> & { place?: Partial<Place> }
type PublicBooking = Partial<Omit<BookingDoc, 'from' | 'to'>> & { from?: Partial<Place>; to?: Partial<Place> }

/** Drops null and undefined values so the snapshot only carries what is set. */
function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) as T
}

export function toPublicItinerary(
  trip: TripDoc,
  items: readonly ItemDoc[],
  bookings: readonly BookingDoc[],
  opts: PublishOptions,
): PublicItinerary {
  const po: PublicOptions = { showCosts: opts.showCosts }
  const t = (pickPublic(trip, tripPrivacy, po) ?? {}) as PublicTrip
  const categoryName = new Map((t.categories ?? []).map((c) => [c.id, c.name]))
  const tripDays = dayRange(trip.startDay, trip.endDay)
  const inTrip = new Set(tripDays)
  const hiddenItems = new Set(opts.hiddenItemIds)
  const hiddenBookings = new Set(opts.hiddenBookingIds)

  type Sortable = { sort: TimelineEntry; entry: PublicEntry }
  const byDay = new Map<string, Sortable[]>(tripDays.map((d) => [d, []]))
  const place = (day: string, s: Sortable) => byDay.get(day)?.push(s)

  for (const raw of items) {
    if (hiddenItems.has(raw._id) || raw.startDay === null) continue
    const it = (pickPublic(raw, itemPrivacy, po) ?? {}) as PublicItem
    const entry: PublicEntry = compact({
      kind: 'item' as const,
      title: it.title!,
      category: it.categoryId ? categoryName.get(it.categoryId) : undefined,
      startDay: raw.startDay,
      endDay: it.endDay ?? undefined,
      startAt: it.startAt ?? undefined,
      endAt: it.endAt ?? undefined,
      placeName: it.place?.name,
      publicTip: it.publicTip ?? undefined,
      estimatedCost: it.estimatedCost ?? undefined,
    })
    const sort: TimelineEntry = { _id: raw._id, kind: 'item', startAt: raw.startAt, sortKey: raw.sortKey }
    for (const d of dayRange(raw.startDay, raw.endDay ?? raw.startDay)) place(d, { sort, entry })
  }

  for (const raw of bookings) {
    if (hiddenBookings.has(raw._id)) continue
    const b = (pickPublic(raw, bookingPrivacy, po) ?? {}) as PublicBooking
    const entry: PublicEntry = compact({
      kind: 'booking' as const,
      type: raw.type,
      startDay: raw.startDay,
      endDay: b.endDay ?? undefined,
      startAt: b.startAt ?? undefined,
      endAt: b.endAt ?? undefined,
      fromName: b.from?.name,
      toName: b.to?.name,
    })
    const sort: TimelineEntry = { _id: raw._id, kind: 'booking', startAt: raw.startAt }
    for (const d of dayRange(raw.startDay, raw.endDay ?? raw.startDay)) {
      if (inTrip.has(d)) place(d, { sort, entry })
    }
  }

  return compact({
    trip: { name: t.name!, destinations: t.destinations ?? [], startDay: t.startDay!, endDay: t.endDay!, cover: t.cover! },
    days: tripDays.map((day) =>
      compact({
        day,
        title: t.days?.[day]?.title,
        entries: byDay.get(day)!.sort((a, b) => compareTimeline(a.sort, b.sort)).map((s) => s.entry),
      }),
    ),
    currency: t.currency,
  })
}

/**
 * Where each snapshot field comes from, as [collection, path in the document].
 * The leak test walks every leaf of a snapshot and checks the source path is
 * public in the privacy maps.
 */
export const SNAPSHOT_SOURCES: Record<string, readonly [keyof typeof SOURCE_MAPS, readonly string[]]> = {
  'trip.name': ['trips', ['name']],
  'trip.destinations': ['trips', ['destinations']],
  'trip.startDay': ['trips', ['startDay']],
  'trip.endDay': ['trips', ['endDay']],
  'trip.cover': ['trips', ['cover']],
  'days.day': ['trips', ['startDay']],
  'days.title': ['trips', ['days', '*', 'title']],
  currency: ['trips', ['currency']],
  'item.title': ['items', ['title']],
  'item.category': ['trips', ['categories', 'name']],
  'item.startDay': ['items', ['startDay']],
  'item.endDay': ['items', ['endDay']],
  'item.startAt': ['items', ['startAt']],
  'item.endAt': ['items', ['endAt']],
  'item.placeName': ['items', ['place', 'name']],
  'item.publicTip': ['items', ['publicTip']],
  'item.estimatedCost': ['items', ['estimatedCost']],
  'booking.type': ['bookings', ['type']],
  'booking.startDay': ['bookings', ['startDay']],
  'booking.endDay': ['bookings', ['endDay']],
  'booking.startAt': ['bookings', ['startAt']],
  'booking.endAt': ['bookings', ['endAt']],
  'booking.fromName': ['bookings', ['from', 'name']],
  'booking.toName': ['bookings', ['to', 'name']],
}

export const SOURCE_MAPS = { trips: tripPrivacy, items: itemPrivacy, bookings: bookingPrivacy } as const
