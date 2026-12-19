import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { TripCard } from '../shared/schema/index.js'
import { haveFrom, markForRefresh, mergeTripCards, SYNC_REVS_KEY, type Revs } from '../src/lib/sync-rules.js'

/** Spec 0011, milestone 3: the phone's sync rules (AC-14, AC-16). */

const card = (id: string, startDay: string, name = id): TripCard => ({
  id,
  name,
  destinations: [],
  startDay,
  endDay: startDay,
  cover: 'ocean',
  coverPhoto: null,
  stage: 'planning',
  memberCount: 1,
  members: [],
})

describe('haveFrom', () => {
  it('leaves out trips with changes waiting, so the server sends them again later (AC-16)', () => {
    expect(haveFrom({ a: 3, b: 5 }, (id) => id === 'b')).toEqual({ a: 3 })
  })
})

describe('mergeTripCards', () => {
  it('takes the server list when nothing is waiting', () => {
    const merged = mergeTripCards(
      [card('a', '2026-12-01', 'Server')],
      [card('a', '2026-12-01', 'Old'), card('gone', '2026-11-01')],
      () => false,
    )
    expect(merged.map((c) => c.name)).toEqual(['Server'])
  })

  it('keeps the phone card for a trip with changes waiting, and a trip created offline (AC-16)', () => {
    const server = [card('a', '2026-12-01', 'Server A'), card('b', '2026-10-01', 'Server B')]
    const cached = [
      card('a', '2026-12-01', 'Edited A'),
      card('new', '2026-11-01', 'Offline trip'),
      card('old', '2026-09-01'),
    ]
    const merged = mergeTripCards(server, cached, (id) => id === 'a' || id === 'new')
    expect(merged.map((c) => c.name)).toEqual(['Edited A', 'Offline trip', 'Server B'])
  })
})

describe('markForRefresh', () => {
  it('forgets one trip revision so the next sync downloads it (AC-11)', () => {
    const qc = new QueryClient()
    qc.setQueryData<Revs>(SYNC_REVS_KEY, { a: 2, b: 4 })
    markForRefresh(qc, 'a')
    expect(qc.getQueryData(SYNC_REVS_KEY)).toEqual({ b: 4 })
    markForRefresh(qc, 'missing')
    expect(qc.getQueryData(SYNC_REVS_KEY)).toEqual({ b: 4 })
  })
})
