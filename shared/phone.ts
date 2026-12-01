import { z } from 'zod'

const E164_RE = /^\+\d{8,15}$/

/** A phone number in E.164 form, e.g. +919876543210. */
export const phone = z.string().regex(E164_RE, 'must be a phone number like +919876543210')

/**
 * Normalizes what people type into E.164 (spec 0002):
 * remove spaces, dashes, dots and brackets; a leading 00 becomes +;
 * a number starting with + keeps its country code; otherwise strip a leading
 * 0, 91 or 0091 when 10 digits remain, and add the default country (+91).
 * Returns null when the result is not a valid number.
 */
export function normalizePhone(input: string, defaultCountry = '+91'): string | null {
  let s = input.trim().replace(/[\s\-.()]/g, '')
  if (s.startsWith('00')) s = `+${s.slice(2)}`

  if (s.startsWith('+')) return E164_RE.test(s) ? s : null
  if (!/^\d+$/.test(s)) return null

  const countryDigits = defaultCountry.replace('+', '')
  for (const prefix of ['00' + countryDigits, countryDigits, '0']) {
    if (s.startsWith(prefix) && s.length - prefix.length === 10) {
      s = s.slice(prefix.length)
      break
    }
  }
  if (s.length !== 10) return null
  const result = `${defaultCountry}${s}`
  return E164_RE.test(result) ? result : null
}
