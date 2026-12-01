import type { TripCard, TripFields } from '../../shared/schema/trip-api.js'

/** Pure helpers behind the trip forms (spec 0005). Kept out of the components so tests can import them. */

/** The fields that differ from the loaded trip; only these are sent (AC-5). */
export function changedFields(before: TripFields, after: TripFields): Partial<TripFields> {
  const out: Partial<TripFields> = {}
  for (const k of Object.keys(after) as (keyof TripFields)[]) {
    if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) (out as Record<string, unknown>)[k as string] = after[k]
  }
  return out
}

/** Adds `draft` to `places` if it is new and fits. Returns the list to save. */
export function withDraft(places: readonly string[], draft: string, max: number): string[] {
  const text = draft.trim()
  if (!text || places.length >= max || places.some((p) => p.toLowerCase() === text.toLowerCase())) return [...places]
  return [...places, text]
}

/** Typed name matches: spaces at the ends and letter case ignored (AC-12). */
export function nameMatches(typed: string, name: string): boolean {
  return typed.trim().toLowerCase() === name.trim().toLowerCase()
}

/** The text that goes with the link in the share sheet (AC-7). */
export const shareText = (tripName: string) => `Join our trip ${tripName} on Trip Album`

export interface TripGroups {
  now: TripCard[]
  upcoming: TripCard[]
  past: TripCard[]
}

/** Happening now; upcoming soonest first; past latest start first (AC-1). */
export function groupTrips(cards: readonly TripCard[]): TripGroups {
  const by = (stage: TripCard['stage']) => cards.filter((c) => c.stage === stage)
  return {
    now: by('live').sort((a, b) => a.startDay.localeCompare(b.startDay)),
    upcoming: by('planning').sort((a, b) => a.startDay.localeCompare(b.startDay) || a.name.localeCompare(b.name)),
    past: by('completed').sort((a, b) => b.startDay.localeCompare(a.startDay) || a.name.localeCompare(b.name)),
  }
}
