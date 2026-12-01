import { describe, expect, it } from 'vitest'
import { dismissedRecently, installPath, isIos } from '../src/lib/install-rules.js'

/** Spec 0011, milestone 5: the install nudge (AC-1, AC-2). */

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

describe('isIos', () => {
  it('spots iPhone Safari and other iPhone browsers', () => {
    expect(isIos({ userAgent: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(isIos({ userAgent: IPHONE_CHROME, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
  })
  it('spots iPad Safari behind its desktop user agent', () => {
    expect(isIos({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
  })
  it('leaves a real Mac and Android alone', () => {
    expect(isIos({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
    expect(isIos({ userAgent: ANDROID_CHROME, platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false)
  })
})

describe('installPath', () => {
  it('uses the browser dialog when it offered one (AC-1)', () => {
    expect(installPath({ installed: false, hasPrompt: true, ios: false })).toBe('native')
  })
  it('shows the guide on iOS (AC-1)', () => {
    expect(installPath({ installed: false, hasPrompt: false, ios: true })).toBe('guide')
  })
  it('has no path on a browser with neither, like desktop Firefox (AC-1)', () => {
    expect(installPath({ installed: false, hasPrompt: false, ios: false })).toBeNull()
  })
  it('never offers inside the installed app (AC-1, AC-2)', () => {
    expect(installPath({ installed: true, hasPrompt: true, ios: false })).toBeNull()
    expect(installPath({ installed: true, hasPrompt: false, ios: true })).toBeNull()
  })
})

describe('dismissedRecently', () => {
  const now = new Date('2026-12-01T12:00:00.000Z')
  it('hides the card for 30 days after dismissing (AC-1)', () => {
    expect(dismissedRecently('2026-11-02T12:00:01.000Z', now)).toBe(true)
  })
  it('shows it again after 30 days', () => {
    expect(dismissedRecently('2026-11-01T12:00:00.000Z', now)).toBe(false)
  })
  it('treats missing or broken values as never dismissed', () => {
    expect(dismissedRecently(null, now)).toBe(false)
    expect(dismissedRecently('not a date', now)).toBe(false)
  })
})
