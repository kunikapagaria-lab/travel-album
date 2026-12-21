import type { ItineraryItem, ItineraryReading, ReadBooking, ReadContact } from '../../shared/itinerary-read.js'
import type { CreateBookingInput } from '../../shared/schema/booking-api.js'

/**
 * What the import sheet offers and how it is saved (spec 0026): each thing the reader found belongs to a page
 * (Plan, Tickets, Contacts, Money, Prep), starts ticked unless the trip already has it, and becomes that page's own
 * record. Pure, so tests import it: relative imports only.
 */

interface Base {
  id: string
  /** The trip already has this, so it starts unticked. */
  have: boolean
  on: boolean
}

export type ImportRow =
  | (Base & { kind: 'item'; item: ItineraryItem })
  | (Base & { kind: 'booking'; booking: ReadBooking })
  | (Base & { kind: 'contact'; contact: ReadContact })
  | (Base & { kind: 'budget'; total: string })
  | (Base & { kind: 'todo'; text: string })
  | (Base & { kind: 'packing'; text: string; section: string | null })

/** What the trip holds already, in the smallest form that tells whether something is a repeat. */
export interface Existing {
  items: readonly { startDay: string | null; title: string }[]
  bookings: readonly { type: string; title: string; startDay: string }[]
  contacts: readonly { phone: string }[]
  todos: readonly { text: string }[]
  packing: readonly { text: string }[]
  /** The budget total already set, if any. */
  budgetTotal: string | null | undefined
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The rows to review, in page order. The budget is offered only to the owner (only they can set it) and only
 * while none is set. `newId` makes each row's id (the id the record is saved with).
 */
export function buildRows(
  reading: ItineraryReading,
  existing: Existing,
  opts: { isOwner: boolean; newId: () => string },
): ImportRow[] {
  const rows: ImportRow[] = []
  const add = (row: Omit<Base, 'id' | 'on'> & Record<string, unknown>) =>
    rows.push({ ...row, id: opts.newId(), on: !row.have } as ImportRow)

  for (const item of reading.items) {
    add({
      kind: 'item',
      item,
      have: existing.items.some((e) => e.startDay === item.day && same(e.title, item.title)),
    })
  }
  for (const booking of reading.bookings) {
    add({
      kind: 'booking',
      booking,
      have: existing.bookings.some(
        (e) => e.type === booking.type && e.startDay === booking.startDay && same(e.title, booking.title),
      ),
    })
  }
  for (const contact of reading.contacts) {
    add({ kind: 'contact', contact, have: existing.contacts.some((e) => e.phone === contact.phone) })
  }
  if (reading.budgetTotal && opts.isOwner) {
    add({ kind: 'budget', total: reading.budgetTotal, have: !!existing.budgetTotal })
  }
  for (const text of reading.todos) add({ kind: 'todo', text, have: existing.todos.some((e) => same(e.text, text)) })
  for (const p of reading.packing) {
    add({ kind: 'packing', text: p.text, section: p.section, have: existing.packing.some((e) => same(e.text, p.text)) })
  }
  return rows
}

/** A Google Maps search for a place, with the trip's first destination so a short name finds the right one. */
export type MapsLink = (place: string) => string

/** The Tickets page record for a booking the reader found. Travellers default to everyone in the trip. */
export function bookingInput(id: string, b: ReadBooking, mapsLink: MapsLink): CreateBookingInput {
  const place = (name: string | null) => (name ? { name, mapsUrl: mapsLink(name) } : null)
  return {
    id,
    type: b.type,
    title: b.title,
    startDay: b.startDay,
    endDay: b.endDay,
    startTime: b.startTime,
    endTime: b.endTime,
    provider: b.provider,
    reference: b.reference,
    // A hotel's one place is its "from" (it opens in Maps); a transfer or flight has both ends.
    from: place(b.type === 'hotel' ? (b.place ?? b.from) : b.from),
    to: b.type === 'hotel' ? null : place(b.to),
    price: b.price,
    notes: b.notes,
    details: b.details,
  } as CreateBookingInput
}

/** Packing items grouped by section, in the order they were read, for the bulk add. */
export function packingBySection(rows: readonly { text: string; section: string | null }[]) {
  const groups = new Map<string | null, string[]>()
  for (const r of rows) groups.set(r.section, [...(groups.get(r.section) ?? []), r.text])
  return [...groups].map(([section, texts]) => ({ section, texts }))
}

/** Splits a list into runs of at most `size`, for the bulk adds. */
export function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
