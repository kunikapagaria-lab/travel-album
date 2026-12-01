import { sortKeyBetween } from './order.js'

/**
 * Pure packing rules (spec 0013), shared by the server and the app so the
 * phone shows what the server will store.
 */

/** The section as stored: a typed name that matches an existing one (ignoring case and spaces) reuses its spelling (AC-6). */
export function matchSection(name: string | null | undefined, existing: readonly (string | null)[]): string | null {
  const wanted = name?.trim().replace(/\s+/g, ' ')
  if (!wanted) return null
  const key = wanted.toLocaleLowerCase('en')
  for (const s of existing) {
    if (s && s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en') === key) return s
  }
  return wanted
}

/** The key that puts an item after every other item on its list. */
export function keyAtEnd(lastKey: string | null): string {
  return sortKeyBetween(lastKey, null)
}

/** `count` keys in a row after `lastKey`, in order (a paste). */
export function keysAtEnd(lastKey: string | null, count: number): string[] {
  const keys: string[] = []
  let prev = lastKey
  for (let i = 0; i < count; i++) {
    prev = sortKeyBetween(prev, null)
    keys.push(prev)
  }
  return keys
}

/** The highest sort key in a list of items, or null when there are none. */
export function lastKeyOf(items: readonly { sortKey: string }[]): string | null {
  let last: string | null = null
  for (const x of items) if (last === null || x.sortKey > last) last = x.sortKey
  return last
}
