import { describe, expect, it } from 'vitest'
import { normalizePhone } from '../shared/phone.js'
import { createContactInput } from '../shared/schema/contact-api.js'
import { callHref, contactLinkText, formatPhone, groupContacts, whatsAppHref } from '../src/lib/contact-rules.js'

describe('normalizePhone (spec 0009, AC-6)', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['0091 9876543210', '+919876543210'],
    ['(91) 98765.43210', '+919876543210'],
    ['+66 81 234 5678', '+66812345678'],
    ['0066812345678', '+66812345678'],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out))
  it.each(['12345', 'call me', '', '+12'])('rejects %j', (input) => expect(normalizePhone(input)).toBeNull())
})

describe('createContactInput', () => {
  it('stores E.164 and defaults notes and link', () => {
    const r = createContactInput.parse({
      id: '01938a00-0000-7000-8000-000000000001',
      name: ' Raju ',
      role: 'driver',
      phone: '98765 43210',
      hasWhatsApp: true,
    })
    expect(r.phone).toBe('+919876543210')
    expect(r.name).toBe('Raju')
    expect(r.notes).toBe('')
    expect(r.link).toBeNull()
  })
  it('refuses an item link from the client', () => {
    const r = createContactInput.safeParse({
      id: '01938a00-0000-7000-8000-000000000001',
      name: 'Guide',
      role: 'guide',
      phone: '9876543210',
      hasWhatsApp: false,
      link: { kind: 'item', id: '01938a00-0000-7000-8000-000000000002' },
    })
    expect(r.success).toBe(false)
  })
})

describe('formatPhone', () => {
  it('formats Indian, US and other numbers readably', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210')
    expect(formatPhone('+14155552671')).toBe('+1 415 555 2671')
    expect(formatPhone('+66812345678')).toBe('+66 81 234 5678')
    expect(formatPhone('+447911123456')).toBe('+44 791 112 3456')
    expect(formatPhone('+971501234567')).toBe('+971 50 123 4567')
    expect(formatPhone('+9779812345678')).toBe('+977 981 234 5678')
  })
})

describe('links (AC-3)', () => {
  it('call and WhatsApp hrefs', () => {
    expect(callHref('+919876543210')).toBe('tel:+919876543210')
    expect(whatsAppHref('+919876543210')).toBe('https://wa.me/919876543210')
  })
})

describe('groupContacts (AC-1)', () => {
  it('emergency first, then driver, hotel, guide, other; names A to Z; empty groups hidden', () => {
    const groups = groupContacts([
      { name: 'zed', role: 'driver' },
      { name: 'Police', role: 'emergency' },
      { name: 'Anil', role: 'driver' },
      { name: 'Éva', role: 'other' },
      { name: 'Marina', role: 'hotel' },
    ])
    expect(groups.map((g) => g.role)).toEqual(['emergency', 'driver', 'hotel', 'other'])
    expect(groups[1]!.contacts.map((c) => c.name)).toEqual(['Anil', 'zed'])
  })
})

describe('contactLinkText (AC-2)', () => {
  const titles = (id: string) => (id === 'b1' ? 'Hotel Marina' : undefined)
  it('day number and label, booking title, nothing when unlinked or gone', () => {
    expect(contactLinkText({ kind: 'day', day: '2026-03-06' }, '2026-03-04', titles)).toBe('Day 3 · Fri 6 Mar')
    expect(contactLinkText({ kind: 'booking', id: 'b1' }, '2026-03-04', titles)).toBe('Hotel Marina')
    expect(contactLinkText({ kind: 'booking', id: 'gone' }, '2026-03-04', titles)).toBeNull()
    expect(contactLinkText(null, '2026-03-04', titles)).toBeNull()
  })
})
