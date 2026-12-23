import { formatDayRange } from './time.js'

/**
 * One person cannot be on two trips at once. Two trips clash when they share a
 * day, except that one may end on the day the next starts (out in the morning,
 * off again in the evening). Two one day trips on the same day clash. Pure, so
 * the server and the app check the same rule.
 */

export interface DateSpan {
  startDay: string
  endDay: string
}

export interface NamedSpan extends DateSpan {
  name: string
}

export function tripsClash(a: DateSpan, b: DateSpan): boolean {
  if (a.startDay === a.endDay && b.startDay === b.endDay) return a.startDay === b.startDay
  return a.startDay < b.endDay && b.startDay < a.endDay
}

/** The first trip in `others` that clashes with `span`, or null. */
export function firstClash<T extends DateSpan>(span: DateSpan, others: readonly T[]): T | null {
  return others.find((o) => tripsClash(span, o)) ?? null
}

/** What to tell a person whose own trip is in the way. */
export function clashMessage(other: NamedSpan): string {
  return `These dates clash with '${other.name}' (${formatDayRange(other.startDay, other.endDay)}). A trip can start on the day another ends, but they can't overlap.`
}

/** When the trip in the way belongs to someone else in the group, it is not named. */
export const GROUP_CLASH_MESSAGE =
  "These dates clash with another trip of someone in this group. A trip can start on the day another ends, but they can't overlap."

/** Joining: the trip you are joining against your own trips. */
export function joinClashMessage(joining: string, other: NamedSpan): string {
  return `You can't join '${joining}': it clashes with your trip '${other.name}' (${formatDayRange(other.startDay, other.endDay)}).`
}
