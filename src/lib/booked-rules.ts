import { sumMoney } from '../../shared/money.js'
import type { BookingType } from '../../shared/schema/booking.js'
import type { SpendCategory } from '../../shared/schema/trip.js'

/**
 * What is already booked or planned, shown on the Budget tab for information
 * (spec 0015 as amended on 2026-12-20). It is never added into Spent: a
 * booking someone also logs as an expense would count twice.
 */

/** Which budget category a booking's price belongs to. */
export const BOOKING_SPEND: Record<BookingType, SpendCategory> = {
  flight: 'travel',
  train: 'travel',
  bus: 'travel',
  car_rental: 'travel',
  hotel: 'stay',
  event: 'activities',
  other: 'other',
}

const positive = (v: string | null | undefined): v is string => !!v && Number(v) > 0

/** Booking prices summed per budget category; categories with nothing booked are left out. */
export function bookedByCategory(
  bookings: readonly { type: BookingType; price: string | null }[],
): Partial<Record<SpendCategory, string>> {
  const out: Partial<Record<SpendCategory, string[]>> = {}
  for (const b of bookings) {
    if (!positive(b.price)) continue
    ;(out[BOOKING_SPEND[b.type]] ??= []).push(b.price)
  }
  return Object.fromEntries(Object.entries(out).map(([c, list]) => [c, sumMoney(list!)])) as Partial<
    Record<SpendCategory, string>
  >
}

/** All booking prices together, or null when nothing has a price. */
export function bookedTotal(bookings: readonly { price: string | null }[]): string | null {
  const prices = bookings.map((b) => b.price).filter(positive)
  return prices.length ? sumMoney(prices) : null
}

/** The rough costs on plan items together, or null when none has one. Items carry their own categories, so no split. */
export function plannedTotal(items: readonly { estimatedCost: string | null }[]): string | null {
  const costs = items.map((i) => i.estimatedCost).filter(positive)
  return costs.length ? sumMoney(costs) : null
}
