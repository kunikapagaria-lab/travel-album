import type { PackingItemView, PackingList } from '../../shared/schema/packing-api.js'
import { MAX_PASTE_ITEMS } from '../../shared/schema/packing-api.js'
import { CAPS } from '../../shared/primitives.js'
import { LIMITS } from '../../shared/limits.js'

/**
 * Pure packing screen rules (spec 0013): grouping, section order, the count
 * line and paste parsing. No React, so tests can check them directly.
 */

export const OTHER_SECTION = 'Other'

export const LIST_LABEL: Record<PackingList, string> = { shared: 'Shared', mine: 'Mine' }

export interface SectionGroup {
  /** The section name, or null for items with no section (shown as "Other", last). */
  name: string | null
  items: PackingItemView[]
}

export interface PackingGroups {
  /** Unpacked items under their section, in order (AC-2). */
  sections: SectionGroup[]
  /** Packed items, in key order (AC-3). */
  packed: PackingItemView[]
  /** Items on the whole list, ignoring the filter (AC-1). */
  total: number
  packedCount: number
}

const byKey = (a: PackingItemView, b: PackingItemView) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)

/**
 * Splits one list into sections and the packed pile. Sections come in the order
 * of their first item (lowest key) and no section sits last. With `assignedTo`
 * only items given to that person stay, in both the sections and the packed
 * pile, but the counts still cover the whole list (AC-5).
 */
export function groupPacking(
  all: readonly PackingItemView[],
  list: PackingList,
  assignedTo: string | null = null,
): PackingGroups {
  const onList = all.filter((x) => x.list === list)
  const shown = assignedTo ? onList.filter((x) => x.assigneeId === assignedTo) : onList
  const open = shown.filter((x) => !x.packed).sort(byKey)

  const bySection = new Map<string | null, PackingItemView[]>()
  for (const x of open) {
    const bucket = bySection.get(x.section)
    if (bucket) bucket.push(x)
    else bySection.set(x.section, [x])
  }
  const named: SectionGroup[] = []
  let none: SectionGroup | null = null
  for (const [name, items] of bySection) {
    if (name === null) none = { name, items }
    else named.push({ name, items })
  }
  return {
    sections: none ? [...named, none] : named,
    packed: shown.filter((x) => x.packed).sort(byKey),
    total: onList.length,
    packedCount: onList.filter((x) => x.packed).length,
  }
}

/** Every section already used on a list, in order of first appearance (for the picker). */
export function sectionsOn(all: readonly PackingItemView[], list: PackingList): string[] {
  const seen: string[] = []
  for (const x of all.filter((i) => i.list === list).sort(byKey)) {
    if (x.section && !seen.includes(x.section)) seen.push(x.section)
  }
  return seen
}

/** "3 of 12 packed" (AC-1). */
export const packedLine = (packed: number, total: number) => `${packed} of ${total} packed`

/** How many more items a list can take before the limit (AC-13). */
export const roomOn = (all: readonly PackingItemView[], list: PackingList) =>
  Math.max(0, LIMITS.packingItems - all.filter((x) => x.list === list).length)

export const limitMessage = (list: PackingList) =>
  `${list === 'shared' ? 'The shared list' : 'Your list'} already has ${LIMITS.packingItems} items`

export interface PasteResult {
  /** One text per non empty line, bullets stripped, trimmed. */
  lines: string[]
  /** What to fix before anything is added, or null when the paste is fine (AC-8). */
  problem: string | null
}

/** A leading bullet (`-`, `*`, `•`) and an optional checkbox (`[ ]`, `[x]`). */
const BULLET = /^\s*(?:(?:[-*]\s+|•\s*))?(?:\[[ xX]?\]\s*)?/

/** One text per non empty line of a paste, bullets and checkboxes stripped, trimmed. Shared with the to do list (spec 0014). */
export function pasteLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.replace(BULLET, '').trim())
    .filter((l) => l.length > 0)
}

/**
 * Turns pasted text into items (AC-8). Nothing is added when a line is too
 * long, there are too many lines, or the list would pass its limit.
 */
export function parsePaste(raw: string, room: number): PasteResult {
  const lines = pasteLines(raw)
  if (lines.length === 0) return { lines, problem: null }
  const long = lines.find((l) => l.length > CAPS.listText)
  if (long) return { lines, problem: `This line is over ${CAPS.listText} characters: "${long.slice(0, 40)}…"` }
  if (lines.length > MAX_PASTE_ITEMS)
    return { lines, problem: `Paste at most ${MAX_PASTE_ITEMS} items at a time; your paste has ${lines.length}` }
  if (lines.length > room) {
    return {
      lines,
      problem: `You can add ${room} more ${room === 1 ? 'item' : 'items'} to this list; your paste has ${lines.length}`,
    }
  }
  return { lines, problem: null }
}

/** "1 item" or "12 items". */
export const countLabel = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`
