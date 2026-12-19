import type { ContactView } from '../../shared/schema/contact-api.js'
import type { ContactDoc } from '../../shared/schema/contact.js'
import { daysBetween, formatDayLabel } from '../../shared/time.js'

/**
 * Pure rules for trip contacts (spec 0009), kept out of React so tests can
 * import them: group order, labels, phone display and the call links.
 */

export type ContactRole = ContactDoc['role']

/** Emergency first, then by how often you need them on the road (AC-1). */
export const ROLE_ORDER: readonly ContactRole[] = ['emergency', 'driver', 'hotel', 'guide', 'other']

export const CONTACT_ROLE_LABELS: Record<ContactRole, string> = {
  emergency: 'Emergency',
  driver: 'Driver',
  hotel: 'Hotel',
  guide: 'Guide',
  other: 'Other',
}

/** Plural headings for the groups in the list. */
export const CONTACT_ROLE_GROUPS: Record<ContactRole, string> = {
  emergency: 'Emergency',
  driver: 'Drivers',
  hotel: 'Hotels',
  guide: 'Guides',
  other: 'Other',
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })

/** Contacts grouped by role in ROLE_ORDER, names A to Z inside a group, empty groups left out (AC-1). */
export function groupContacts<T extends Pick<ContactView, 'role' | 'name'>>(
  list: readonly T[],
): { role: ContactRole; contacts: T[] }[] {
  return ROLE_ORDER.map((role) => ({ role, contacts: list.filter((c) => c.role === role).sort(byName) })).filter(
    (g) => g.contacts.length > 0,
  )
}

/**
 * A readable number from E.164 (spec 0009): "+91 98765 43210" for India;
 * otherwise the country code (its length from the ITU numbering zones)
 * and the rest as the last 4 digits plus groups of 3. Approximate by design, no library.
 */
export function formatPhone(e164: string): string {
  const digits = e164.replace(/^\+/, '')
  if (digits.startsWith('91') && digits.length === 12) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  if (digits.startsWith('1') && digits.length === 11) {
    return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
  }
  const cc = digits.slice(0, countryCodeLength(digits))
  const rest = digits.slice(cc.length)
  // The last 4 digits together, then groups of 3 counting back: "81 234 5678".
  const groups: string[] = []
  let end = rest.length
  let size = 4
  while (end > 0) {
    const start = Math.max(0, end - size)
    groups.unshift(rest.slice(start, end))
    end = start
    size = 3
  }
  return `+${cc} ${groups.join(' ')}`
}

/**
 * How many digits the country code has, from the ITU numbering zones:
 * 1 and 7 are one digit; most of zone 2 (not 20 or 27) and the listed
 * prefixes in other zones are three; everything else is two.
 */
export function countryCodeLength(digits: string): 1 | 2 | 3 {
  if (/^[17]/.test(digits)) return 1
  if (/^2[1-689]/.test(digits)) return 3
  if (/^(35|37|38|42|50|59|67|68|69|85|87|88|96|97|99)/.test(digits)) return 3
  return 2
}

/** Opens the dialer (AC-3). */
export const callHref = (phone: string) => `tel:${phone}`

/** Opens a WhatsApp chat (AC-3): the universal link takes the number without the plus. */
export const whatsAppHref = (phone: string) => `https://wa.me/${phone.replace(/^\+/, '')}`

/** "Day 3 · Wed 4 Mar" or the booking's title; null when unlinked or the target is gone (AC-2). */
export function contactLinkText(
  link: ContactView['link'],
  tripStartDay: string,
  bookingTitle: (id: string) => string | undefined,
): string | null {
  if (!link) return null
  if (link.kind === 'day') return `Day ${daysBetween(tripStartDay, link.day) + 1} · ${formatDayLabel(link.day)}`
  if (link.kind === 'booking') return bookingTitle(link.id) ?? null
  return null
}
