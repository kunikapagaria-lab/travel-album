import { queryOptions } from '@tanstack/react-query'

/**
 * The destination wheel's place data (spec 0008, AC-15 to AC-17): static files
 * built by scripts/build-places.ts from the countries states cities database
 * (ODbL). Countries and the search index are precached with the app; a
 * country's states load when you open it.
 */

/** The wheel opens centred on your home country. */
export const HOME_COUNTRY = 'IN'

export const PLACE_DATA_CREDIT = 'Place data: countries states cities database, ODbL'

export interface Country {
  code: string
  name: string
  hasStates: boolean
}

/** One search entry: a name, its country code, and whether it is a country ("c") or a state ("s"). */
export type SearchEntry = [name: string, countryCode: string, kind: 'c' | 's']

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`Couldn't load ${path} (${res.status})`)
  return (await res.json()) as T
}

const forever = { staleTime: Infinity, gcTime: Infinity } as const

export const countriesQuery = queryOptions({
  queryKey: ['places', 'countries'],
  queryFn: () => getJson<Country[]>('/places/countries.json'),
  ...forever,
})

export const statesQuery = (code: string) =>
  queryOptions({
    queryKey: ['places', 'states', code],
    queryFn: () => getJson<string[]>(`/places/states/${encodeURIComponent(code)}.json`),
    ...forever,
  })

export const searchIndexQuery = queryOptions({
  queryKey: ['places', 'search'],
  queryFn: () => getJson<SearchEntry[]>('/places/search.json'),
  ...forever,
})

/** Accents and case ignored (AC-17): "Réunion" matches "reunion". */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** How a pick is stored on the trip (AC-19): "Kerala, India" for a state, "India" for a country. */
export function placeLabel(name: string, countryName?: string): string {
  return countryName ? `${name}, ${countryName}` : name
}

/** The place without its country, for the trip name and chips: "Kerala, India" → "Kerala". */
export function shortPlace(place: string): string {
  return place.split(',')[0]!.trim()
}

/** Search results: names starting with the text first, then containing it; at most `max`. */
export function searchPlaces(index: readonly SearchEntry[], text: string, max = 30): SearchEntry[] {
  const q = foldText(text)
  if (!q) return []
  const starts: SearchEntry[] = []
  const contains: SearchEntry[] = []
  for (const e of index) {
    const f = foldText(e[0])
    if (f.startsWith(q)) starts.push(e)
    else if (f.includes(q)) contains.push(e)
    if (starts.length >= max) break
  }
  // Countries before states when both start with the text.
  starts.sort((a, b) => (a[2] === b[2] ? 0 : a[2] === 'c' ? -1 : 1))
  return [...starts, ...contains].slice(0, max)
}
