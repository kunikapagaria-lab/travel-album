import { api } from '@/lib/api'
import type { ItineraryReading, ReadItineraryInput } from '../../shared/itinerary-read'

/** Asks the server to read an itinerary's text with Gemini (spec 0026). Failures throw an `ApiRequestError` with a message to show. */
export async function readItineraryText(input: ReadItineraryInput): Promise<ItineraryReading> {
  return (await api.itinerary.read.$post({ json: input })).json()
}
