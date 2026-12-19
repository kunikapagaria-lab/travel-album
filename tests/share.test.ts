import { describe, expect, it } from 'vitest'
import { SHARE_SLUG, putShareInput } from '../shared/schema/index.js'
import { newShareSlug } from '../server/tokens.js'

describe('share address', () => {
  it('is 22 url safe characters and never repeats', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const slug = newShareSlug()
      expect(slug).toMatch(SHARE_SLUG)
      seen.add(slug)
    }
    expect(seen.size).toBe(200)
  })

  it('rejects guessable or malformed addresses', () => {
    for (const bad of ['', 'abc', 'a'.repeat(21), 'a'.repeat(23), 'a'.repeat(21) + '/', 'a'.repeat(21) + ' ']) {
      expect(SHARE_SLUG.test(bad)).toBe(false)
    }
  })
})

describe('putShareInput', () => {
  it('accepts the owner choices and rejects a missing costs switch', () => {
    expect(putShareInput.safeParse({ hiddenItemIds: [], hiddenBookingIds: [], showCosts: false }).success).toBe(true)
    expect(putShareInput.safeParse({ hiddenItemIds: [], hiddenBookingIds: [] }).success).toBe(false)
  })
})
