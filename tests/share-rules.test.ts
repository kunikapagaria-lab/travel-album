import { describe, expect, it } from 'vitest'
import type { PublicEntry } from '../shared/schema/shared-itinerary.js'
import { entryTitle, shareUrl } from '../src/lib/share-rules.js'

describe('the shared page link (spec 0024, AC-3)', () => {
  it('builds the address from the site origin and the slug', () => {
    expect(shareUrl('https://travel-album-phi.vercel.app', 'abc')).toBe('https://travel-album-phi.vercel.app/s/abc')
    expect(shareUrl('https://x.app/', 'abc')).toBe('https://x.app/s/abc')
  })
})

describe('entry titles on the shared page (AC-10)', () => {
  const item: PublicEntry = { kind: 'item', title: 'Tea garden walk', startDay: '2026-12-21' }
  const flight = (over: Partial<Extract<PublicEntry, { kind: 'booking' }>> = {}): PublicEntry => ({
    kind: 'booking',
    type: 'flight',
    startDay: '2026-12-20',
    ...over,
  })

  it('shows an item by its title', () => {
    expect(entryTitle(item)).toBe('Tea garden walk')
  })

  it('shows a booking by its type and where from and to, never a reference or title', () => {
    expect(entryTitle(flight({ fromName: 'Bengaluru airport', toName: 'Kochi airport' }))).toBe(
      'Flight: Bengaluru airport to Kochi airport',
    )
    expect(entryTitle(flight({ fromName: 'Fort House' }))).toBe('Flight: Fort House')
    expect(entryTitle(flight())).toBe('Flight')
    expect(entryTitle(flight({ type: 'hotel', fromName: 'Fort House' }))).toBe('Stay: Fort House')
  })
})
