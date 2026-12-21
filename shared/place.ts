import type { Place } from './primitives.js'

const SEARCH = 'https://www.google.com/maps/search/?api=1&query='

/** A Google Maps search link for some words. No key needed. */
export const mapsSearchHref = (query: string): string => SEARCH + encodeURIComponent(query)

/**
 * Where tapping a place goes (spec 0006, AC-7): its own maps link when set,
 * else a Google Maps search for the name and address. The universal link
 * opens the Maps app on Android and iPhone, or the website without it.
 */
export function mapsHref(place: Pick<Place, 'name' | 'address' | 'mapsUrl'>): string {
  if (place.mapsUrl) return place.mapsUrl
  const query = [place.name, place.address]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(', ')
  return SEARCH + encodeURIComponent(query)
}
