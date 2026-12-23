import Big from 'big.js'
import { CURRENCIES } from '../../shared/currency.js'

/**
 * Exchange rates for expenses paid in another currency (spec 0028). Pure, so
 * tests can check it. The table comes from a free daily rate list that needs
 * no key; the app keeps the last one it got, so it works with no signal.
 */

/** 1 unit of `base` is worth `perUnit[code]` units of that currency (codes are upper case). */
export interface RatesTable {
  /** The day the list was made, "2026-12-23". */
  date: string
  base: string
  perUnit: Record<string, number>
}

/** Reads the answer of the rate list for `base`, keeping only the currencies the app uses. Null if it is not usable. */
export function parseRates(json: unknown, base: string): RatesTable | null {
  if (typeof json !== 'object' || json === null) return null
  const record = json as Record<string, unknown>
  const table = record[base.toLowerCase()]
  if (typeof record.date !== 'string' || typeof table !== 'object' || table === null) return null
  const perUnit: Record<string, number> = {}
  for (const code of CURRENCIES) {
    const n = (table as Record<string, unknown>)[code.toLowerCase()]
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) perUnit[code] = n
  }
  return Object.keys(perUnit).length > 0 ? { date: record.date, base, perUnit } : null
}

/** "0.55": how much of the trip currency 1 unit of `foreign` is, up to 8 decimals with no trailing zeros. Null if unknown. */
export function rateFor(table: RatesTable | null | undefined, foreign: string): string | null {
  const n = table?.perUnit[foreign]
  if (!n) return null
  const text = new Big(1)
    .div(n)
    .round(8)
    .toFixed(8)
    .replace(/\.?0+$/, '')
  return text === '' || text === '0' ? null : text
}

/** The rate of the newest expense paid in `currency`, so the next one starts from what the group used. */
export function lastRateFor(
  expenses: readonly { createdAt: string; foreign?: { currency: string; rate: string } | undefined }[],
  currency: string,
): string | null {
  let best: { createdAt: string; rate: string } | null = null
  for (const e of expenses) {
    if (e.foreign?.currency !== currency) continue
    if (!best || e.createdAt > best.createdAt) best = { createdAt: e.createdAt, rate: e.foreign.rate }
  }
  return best?.rate ?? null
}
