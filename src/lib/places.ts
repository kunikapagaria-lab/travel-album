import { queryOptions } from '@tanstack/react-query'

/**
 * The destination wheel's place data (spec 0008, AC-15 to AC-17): static files
 * built by scripts/build-places.ts from the countries states cities database
 * (ODbL). Countries and the search index are precached with the app; a
 * country's states load when you open it.
 */

/** The wheel opens centred on your home country. */
export const HOME_COUNTRY = 'IN'

export const PLACE_DATA_CREDIT = 'Place data: countries states cities database, © OpenStreetMap contributors, ODbL'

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

/** One city: its name and country code. */
export type CityEntry = [name: string, countryCode: string]

/** Which city file holds names starting like this, or null until two letters are typed. Matches `shardOf` in the build script. */
export function cityShard(text: string): string | null {
  const key = foldText(text)
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 2)
  return key.length === 2 ? key : null
}

export const citiesQuery = (shard: string) =>
  queryOptions({
    queryKey: ['places', 'cities', shard],
    queryFn: async (): Promise<CityEntry[]> => {
      const res = await fetch(`/places/cities/${shard}.json`)
      // No file means no city starts with those letters (the dev server answers with the app page).
      if (res.status === 404 || !res.headers.get('content-type')?.includes('json')) return []
      if (!res.ok) throw new Error(`Couldn't load cities (${res.status})`)
      return (await res.json()) as CityEntry[]
    },
    ...forever,
  })

export interface Suggestion {
  /** What is stored on the trip, e.g. "Manali, India". */
  value: string
  name: string
  /** The country, for states and cities. */
  where: string | null
  kind: 'country' | 'state' | 'city'
}

/** Countries and states first, then cities starting with the text; no value twice; at most `max`. */
export function suggestPlaces(
  index: readonly SearchEntry[],
  cities: readonly CityEntry[],
  countryName: (code: string) => string,
  text: string,
  max = 12,
): Suggestion[] {
  const q = foldText(text)
  if (!q) return []
  const out: Suggestion[] = []
  const seen = new Set<string>()
  const add = (name: string, code: string, kind: Suggestion['kind']) => {
    const country = countryName(code)
    const value = kind === 'country' ? name : placeLabel(name, country)
    if (out.length >= max || seen.has(value.toLowerCase())) return
    seen.add(value.toLowerCase())
    out.push({ value, name, where: kind === 'country' ? null : country, kind })
  }
  const top = searchPlaces(index, text, max)
  // Leave room for cities when many states match.
  for (const [name, code, kind] of top.slice(0, Math.ceil(max / 2))) add(name, code, kind === 'c' ? 'country' : 'state')
  const matching = cities.filter(([name]) => foldText(name).startsWith(q))
  // An exact name goes first, so "Goa" or "Paris" is not buried.
  matching.sort((a, b) => Number(foldText(b[0]) === q) - Number(foldText(a[0]) === q) || a[0].length - b[0].length)
  for (const [name, code] of matching) add(name, code, 'city')
  for (const [name, code, kind] of top.slice(Math.ceil(max / 2))) add(name, code, kind === 'c' ? 'country' : 'state')
  return out
}

/** Accents and case ignored (AC-17): "Réunion" matches "reunion". */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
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
