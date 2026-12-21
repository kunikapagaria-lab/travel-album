import { queryOptions } from '@tanstack/react-query'

/**
 * Live place search, like typing in Google Maps: any city, landmark, beach or
 * café. It asks Photon (photon.komoot.io), a free search over OpenStreetMap that
 * needs no key, with only the text typed. Offline or on any problem the
 * bundled city, state and country lists in `places.ts` still answer.
 */

const ENDPOINT = 'https://photon.komoot.io/api/'
const MAX_LABEL = 120

export interface LookupPlace {
  /** What is stored on the trip, e.g. "Fort Aguada, Goa, India". */
  value: string
  name: string
  /** The area it is in, e.g. "Sinquerim, Goa, India". */
  where: string | null
  /** What kind of place it is, e.g. "fort" or "beach". */
  kind: string
}

interface PhotonProps {
  name?: string
  city?: string
  district?: string
  county?: string
  state?: string
  country?: string
  osm_value?: string
}

const clean = (parts: (string | undefined)[], skip?: string) => {
  const seen = new Set<string>([(skip ?? '').toLowerCase()])
  return parts.filter((p): p is string => {
    const t = p?.trim()
    if (!t || seen.has(t.toLowerCase())) return false
    seen.add(t.toLowerCase())
    return true
  })
}

/** Photon's answer as places: no nameless results, no repeats, and a label short enough to store. */
export function parsePhoton(json: unknown, max = 6): LookupPlace[] {
  const features = (json as { features?: { properties?: PhotonProps }[] } | null)?.features
  if (!Array.isArray(features)) return []
  const out: LookupPlace[] = []
  const seen = new Set<string>()
  for (const f of features) {
    const p = f?.properties
    const name = p?.name?.trim()
    if (!p || !name) continue
    const area = clean([p.city ?? p.district ?? p.county, p.state, p.country], name)
    const value = [name, ...area].join(', ').slice(0, MAX_LABEL)
    if (seen.has(value.toLowerCase())) continue
    seen.add(value.toLowerCase())
    out.push({
      value,
      name,
      where: area.length ? area.join(', ') : null,
      kind: p.osm_value?.replace(/_/g, ' ') || 'place',
    })
    if (out.length >= max) break
  }
  return out
}

export const placeLookupQuery = (text: string) =>
  queryOptions({
    queryKey: ['places', 'lookup', text.toLowerCase()],
    queryFn: async ({ signal }): Promise<LookupPlace[]> => {
      const res = await fetch(`${ENDPOINT}?q=${encodeURIComponent(text)}&limit=8&lang=en`, { signal })
      if (!res.ok) throw new Error(`Place search failed (${res.status})`)
      return parsePhoton(await res.json())
    },
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  })
