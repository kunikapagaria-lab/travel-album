import type { BookingFormValues } from '@/lib/bookings'
import type { TicketFields } from '@/lib/ticket-parse'
import type { BookingType } from '../../shared/schema/booking'

const NAMES = {
  reference: 'booking reference',
  startDay: 'start day',
  startTime: 'start time',
  endDay: 'end day',
  endTime: 'end time',
  fromName: 'from',
  toName: 'to',
  provider: 'booked with',
  seat: 'seat',
  price: 'price',
} as const

/** The empty form of the ticket's type with everything that was read put in. */
export function formFromTicket(
  found: TicketFields,
  empty: (type: BookingType) => BookingFormValues,
): { values: BookingFormValues; note: string } {
  const values = empty(found.type)
  const filled: string[] = []
  for (const key of Object.keys(NAMES) as (keyof typeof NAMES)[]) {
    const v = found[key]
    if (!v) continue
    values[key] = v
    filled.push(NAMES[key])
  }
  if (found.title) values.title = found.title
  else if (found.details.flightNumber)
    values.title = `${found.details.airline ?? 'Flight'} ${found.details.flightNumber}`
  values.details = { ...found.details }
  const missing = [
    !found.reference && 'booking reference',
    !found.startDay && 'date',
    !found.startTime && 'time',
  ].filter(Boolean)
  const note =
    filled.length === 0
      ? "Couldn't pick out the details from this ticket. It is attached; please fill the form yourself."
      : `Filled from your PDF: ${filled.join(', ')}. Please check everything before adding.${missing.length ? ` Not found: ${missing.join(', ')}.` : ''}`
  return { values, note }
}
