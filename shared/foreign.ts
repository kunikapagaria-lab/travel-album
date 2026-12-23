import Big from 'big.js'
import { z } from 'zod'
import { currency } from './currency.js'
import { money } from './money.js'

/**
 * An expense paid in another currency (spec 0028). The expense's own `amount`
 * stays in the trip's currency, so balances, the budget and settle up never
 * change; `foreign` keeps what was actually paid and the rate used, so the
 * conversion never moves afterwards.
 */

/** The trip's currency per 1 unit of the other one: "0.55" for yen in rupees. Up to 8 decimals for tiny units. */
const RATE_RE = /^\d{1,6}(\.\d{1,8})?$/

/** Zod runs every check, so this is also called with text that is not a number: look at the shape first. */
const isPositive = (r: string) => RATE_RE.test(r) && new Big(r).gt(0)

export const rateText = z
  .string()
  .trim()
  .regex(RATE_RE, 'Enter a rate like 0.55')
  .refine(isPositive, 'Enter a rate more than 0')

/** What was paid, in the other currency, and the rate that turned it into the trip's currency. */
export const foreignAmount = z.object({ currency, amount: money, rate: rateText })
export type ForeignAmount = z.infer<typeof foreignAmount>

/** The trip currency amount for `amount` of the other currency at `rate`, to the nearest 0.01. */
export function convertMoney(amount: string, rate: string): string {
  return new Big(amount).times(rate).round(2, Big.roundHalfUp).toFixed(2)
}

/** Whether `amount` (trip currency) is what `foreign` converts to. */
export const matchesRate = (amount: string, foreign: ForeignAmount) =>
  convertMoney(foreign.amount, foreign.rate) === amount
