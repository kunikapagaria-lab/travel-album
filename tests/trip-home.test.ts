import { describe, expect, it } from 'vitest'
import type { TripCard } from '../shared/schema/index.js'
import { placeKey, photoUrl } from '../shared/schema/photo.js'
import { chronological, focusIndex, gridOrder, openingHeadline, matchesTrip, stageBadge } from '../src/lib/trip-home.js'

const card = (
  name: string,
  stage: TripCard['stage'],
  startDay: string,
  endDay = startDay,
  destinations: string[] = [],
): TripCard => ({
  id: name,
  name,
  destinations,
  startDay,
  endDay,
  cover: 'dusk',
  coverPhoto: null,
  stage,
  memberCount: 1,
  members: [],
})

const TODAY = '2026-12-01'

describe('opening headline (spec 0008, AC-2)', () => {
  it('a live trip shows its day number', () => {
    expect(openingHeadline([card('Kerala', 'live', '2026-11-29', '2026-12-05')], TODAY)).toBe('Day 3 in Kerala')
  })
  it('the soonest upcoming trip counts down, with tomorrow for one day', () => {
    const cards = [card('Goa', 'planning', '2027-01-10'), card('Kerala', 'planning', '2026-12-11')]
    expect(openingHeadline(cards, TODAY)).toBe('Kerala in 10 days')
    expect(openingHeadline([card('Kerala', 'planning', '2026-12-02')], TODAY)).toBe('Kerala tomorrow')
  })
  it('nothing ahead: where to next', () => {
    expect(openingHeadline([card('Old', 'completed', '2026-01-01')], TODAY)).toBe('Where to next?')
    expect(openingHeadline([], TODAY)).toBe('Where to next?')
  })
})

describe('carousel and grid (AC-6, AC-8)', () => {
  const cards = [
    card('B', 'completed', '2026-06-01'),
    card('D', 'planning', '2027-01-01'),
    card('A', 'completed', '2026-01-01'),
    card('C', 'planning', '2026-12-20'),
  ]
  it('carousel runs oldest to newest and opens on the next upcoming trip', () => {
    const sorted = chronological(cards)
    expect(sorted.map((c) => c.name)).toEqual(['A', 'B', 'C', 'D'])
    expect(focusIndex(sorted)).toBe(2)
  })
  it('opens on the live trip when there is one, else the latest past', () => {
    expect(focusIndex(chronological([...cards, card('L', 'live', '2026-11-30', '2026-12-03')]))).toBe(2)
    expect(focusIndex(chronological(cards.filter((c) => c.stage === 'completed')))).toBe(1)
  })
  it('grid: upcoming soonest first, then past latest first', () => {
    expect(gridOrder(cards).map((c) => c.name)).toEqual(['C', 'D', 'B', 'A'])
  })
  it('stage badges', () => {
    expect(stageBadge(card('x', 'planning', '2026-12-11'), TODAY)).toBe('In 10 days')
    expect(stageBadge(card('x', 'planning', '2026-12-02'), TODAY)).toBe('Tomorrow')
    expect(stageBadge(card('x', 'live', '2026-11-30'), TODAY)).toBe('Live')
    expect(stageBadge(card('x', 'completed', '2026-03-01', '2026-03-04'), TODAY)).toBe('Ended 4 Mar')
  })
})

describe('photo helpers (spec 0008)', () => {
  it('placeKey ignores case and spacing', () => {
    expect(placeKey('  Kerala,   INDIA ')).toBe('kerala, india')
  })
  it('photoUrl caps the width at 2400 and adds the crop parameters', () => {
    const url = new URL(photoUrl('https://images.unsplash.com/photo-1?ixid=a', 5000, 2))
    expect(url.searchParams.get('w')).toBe('2400')
    expect(url.searchParams.get('h')).toBe('1200')
    expect(url.searchParams.get('ixid')).toBe('a')
    expect(url.searchParams.get('fit')).toBe('crop')
  })
})

describe('matchesTrip (search as you type)', () => {
  const t = { name: 'Himachal Road Trip', destinations: ['Manali, Himachal Pradesh', 'Kasol'] }
  it('matches parts of words in any case', () => {
    expect(matchesTrip(t, 'him')).toBe(true)
    expect(matchesTrip(t, 'ROAD')).toBe(true)
    expect(matchesTrip(t, 'asol')).toBe(true)
  })
  it('needs every typed word, in the name or a place', () => {
    expect(matchesTrip(t, 'road man')).toBe(true)
    expect(matchesTrip(t, 'road goa')).toBe(false)
  })
  it('matches everything when empty', () => {
    expect(matchesTrip(t, '')).toBe(true)
    expect(matchesTrip(t, '   ')).toBe(true)
  })
})
