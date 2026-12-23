import { z } from 'zod'

/**
 * Currencies a trip may use, and that an expense may be paid in (spec 0028).
 * Money is always stored in steps of 0.01 (spec 0002), so a currency without
 * cents (yen, won, dong) is typed as whole units and kept as "3000.00", and a
 * three decimal one (dinar, rial) is typed to the nearest 0.01.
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
  'BTN',
  'JPY',
  'KRW',
  'CNY',
  'IDR',
  'VND',
  'PHP',
  'TRY',
  'ZAR',
  'EGP',
  'KWD',
  'OMR',
  'BHD',
] as const

export const DEFAULT_CURRENCY = 'INR'

export const currency = z.enum(CURRENCIES)
export type Currency = z.infer<typeof currency>
