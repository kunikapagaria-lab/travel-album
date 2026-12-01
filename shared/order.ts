import { generateKeyBetween } from 'fractional-indexing'

/**
 * Sort key for untimed items within a day (spec 0002): a string that sorts
 * between its neighbours, so reordering never renumbers other items.
 * Pass null for "start" or "end".
 */
export function sortKeyBetween(before: string | null, after: string | null): string {
  return generateKeyBetween(before, after)
}
