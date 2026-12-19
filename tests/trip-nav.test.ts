import { describe, expect, it } from 'vitest'
import { hidesSidebar } from '../src/lib/sidebar-rules.js'
import { OLD_TRIP_PATHS, redirectFor } from '../src/lib/trip-redirects.js'

describe('old trip paths (spec 0018, AC-18)', () => {
  it('maps each old path to its new screen', () => {
    expect(redirectFor('more')).toEqual({ to: 'settings' })
    expect(redirectFor('budget')).toEqual({ to: 'money' })
    expect(redirectFor('packing')).toEqual({ to: 'prep', hash: 'packing' })
    expect(redirectFor('todos')).toEqual({ to: 'prep', hash: 'todos' })
  })

  it('leaves live paths alone', () => {
    for (const live of ['plan', 'tickets', 'prep', 'money', 'album', 'settings', 'toString'])
      expect(redirectFor(live)).toBeNull()
    expect(Object.keys(OLD_TRIP_PATHS)).toHaveLength(4)
  })
})

describe('the laptop sidebar (spec 0018, AC-16)', () => {
  it('is hidden on the new trip flow and Albums, with or without a trailing slash', () => {
    for (const path of ['/trips/new', '/trips/new/', '/albums', '/albums/']) expect(hidesSidebar(path)).toBe(true)
  })

  it('shows on Trips, All trips and inside a trip', () => {
    for (const path of ['/trips', '/trips/all', '/trips/abc/plan', '/trips/abc/settings', '/trips/abc/album']) {
      expect(hidesSidebar(path)).toBe(false)
    }
  })
})
