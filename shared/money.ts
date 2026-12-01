import Big from 'big.js'
import { z } from 'zod'

/**
 * Money is a decimal string in the trip's currency (spec 0002).
 * Stored form is always canonical `x.yy`. Never use Number arithmetic on it.
 */
const STORED_RE = /^\d{1,9}\.\d{2}$/
const INPUT_RE = /^\d{1,9}(\.\d{1,2})?$/

/** Canonical stored money, e.g. "1250.50". Used in document schemas. */
export const money = z.string().regex(STORED_RE, 'must be an amount like 1250.50')

/** Money as people type it ("1250", "1250.5"), normalized to the stored form. Used in input schemas. */
export const moneyInput = z
  .string()
  .trim()
  .regex(INPUT_RE, 'must be an amount with at most 2 decimals')
  .transform((s) => new Big(s).toFixed(2))

export function toMoney(value: Big | string): string {
  return new Big(value).toFixed(2)
}

export function addMoney(a: string, b: string): string {
  return new Big(a).plus(b).toFixed(2)
}

export function sumMoney(values: readonly string[]): string {
  return values.reduce((acc, v) => acc.plus(v), new Big(0)).toFixed(2)
}

export function compareMoney(a: string, b: string): -1 | 0 | 1 {
  return new Big(a).cmp(b) as -1 | 0 | 1
}

/**
 * Splits an amount equally. Each share is floored to 2 decimals and the
 * remainder goes 0.01 at a time to the earliest listed users, so the shares
 * always add up exactly to the amount.
 */
export function splitEqual(amount: string, userIds: readonly string[]): { userId: string; amount: string }[] {
  if (userIds.length === 0) throw new Error('splitEqual needs at least one user')
  const total = new Big(amount)
  const base = total.div(userIds.length).round(2, Big.roundDown)
  let leftoverCents = total.minus(base.times(userIds.length)).times(100).toNumber()
  return userIds.map((userId) => {
    const extra = leftoverCents > 0 ? 0.01 : 0
    if (extra) leftoverCents -= 1
    return { userId, amount: base.plus(extra).toFixed(2) }
  })
}
