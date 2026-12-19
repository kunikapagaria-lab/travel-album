import { z } from 'zod'

/**
 * Currencies a trip may use: only ones with 2 decimal places, because every
 * money helper works in steps of 0.01 (spec 0002). Yen, dinar and similar wait
 * for the deferred multiple currencies feature.
 */
export const CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'QAR',
  'SGD',
  'THB',
  'MYR',
  'HKD',
  'AUD',
  'NZD',
  'CAD',
  'CHF',
  'LKR',
  'NPR',
  'MVR',
] as const

export const DEFAULT_CURRENCY = 'INR'

export const currency = z.enum(CURRENCIES)
export type Currency = z.infer<typeof currency>
