import { describe, expect, it } from 'vitest'
import { tabSlide } from '../src/lib/tab-slide.js'

const bar = (...names: string[]) => names.map((n) => ({ to: `/trips/$tripId/${n}` }))

describe('sliding between trip tabs', () => {
  const tabs = bar('plan', 'tickets', 'prep', 'money', 'album')
  it('goes the way of the tab pressed', () => {
    expect(tabSlide(tabs, '/trips/t/plan', '/trips/t/money')).toBe('tab-forward')
    expect(tabSlide(tabs, '/trips/t/album', '/trips/t/tickets/')).toBe('tab-back')
  })
  it('follows the order of the bar, as on a finished trip where Album comes first', () => {
    expect(tabSlide(bar('album', 'plan'), '/trips/t/album', '/trips/t/plan')).toBe('tab-forward')
  })
  it('stays still on the same tab or from a page that is not a tab', () => {
    expect(tabSlide(tabs, '/trips/t/plan', '/trips/t/plan')).toBeNull()
    expect(tabSlide(tabs, '/trips/t/settings', '/trips/t/plan')).toBeNull()
  })
})
