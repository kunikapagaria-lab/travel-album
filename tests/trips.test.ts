import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { countAffectedItems, newTripDoc, toTripCard, toTripView, type Profiles } from '../server/domain/trip-view.js'
import { ApiError } from '../server/errors.js'
import { createTripInput, patchTripInput, tripFields, type TripCard } from '../shared/schema/index.js'
import { formatDayRange, formatShortDay, tripStatusText } from '../shared/time.js'
import { changedFields, groupTrips, shareText, withDraft } from '../src/lib/trip-form.js'
import { EDITOR, makeItem, makeTrip, OWNER, STRANGER } from './fixtures.js'

const TODAY = '2026-11-30'

describe('formatDayRange (spec 0005 value sourcing)', () => {
  it('reads "Wed 4 Mar to Mon 9 Mar" within the current year', () => {
    expect(formatDayRange('2026-03-04', '2026-03-09', TODAY)).toBe('Wed 4 Mar to Mon 9 Mar')
  })
  it('adds the year to both ends when either is not this year', () => {
    expect(formatDayRange('2026-12-30', '2027-01-02', TODAY)).toBe('Wed 30 Dec 2026 to Sat 2 Jan 2027')
    expect(formatDayRange('2027-03-04', '2027-03-09', TODAY)).toBe('Thu 4 Mar 2027 to Tue 9 Mar 2027')
  })
  it('shows one day for a one day trip', () => {
    expect(formatDayRange('2026-12-20', '2026-12-20', TODAY)).toBe('Sun 20 Dec')
  })
  it('uses the India year: 31 Dec 20:00 UTC is already next year in India', () => {
    const indiaNewYear = '2027-01-01' // todayIst(new Date('2026-12-31T20:00:00Z'))
    expect(formatDayRange('2027-01-05', '2027-01-06', indiaNewYear)).toBe('Tue 5 Jan to Wed 6 Jan')
  })
})

describe('tripStatusText (AC-4)', () => {
  it('counts down before the trip', () => {
    expect(tripStatusText('2026-12-12', '2026-12-18', TODAY)).toBe('Starts in 12 days')
    expect(tripStatusText('2026-12-01', '2026-12-03', TODAY)).toBe('Starts in 1 day')
  })
  it('counts the day during the trip, first and last days included', () => {
    expect(tripStatusText('2026-11-28', '2026-12-04', TODAY)).toBe('Day 3 of 7')
    expect(tripStatusText(TODAY, TODAY, TODAY)).toBe('Day 1 of 1')
    expect(tripStatusText('2026-11-24', TODAY, TODAY)).toBe('Day 7 of 7')
  })
  it('says when it ended, with the year only when needed', () => {
    expect(tripStatusText('2026-03-01', '2026-03-04', TODAY)).toBe('Ended 4 Mar')
    expect(tripStatusText('2025-03-01', '2025-03-04', TODAY)).toBe('Ended 4 Mar 2025')
    expect(formatShortDay('2026-11-29', TODAY)).toBe('29 Nov')
  })
})

describe('trip form and request schemas (AC-2, AC-5)', () => {
  const good = {
    id: uuidv7(),
    name: '  Goa  ',
    destinations: ['Panaji'],
    startDay: '2026-12-20',
    endDay: '2026-12-22',
    cover: 'ocean',
  }
  it('trims the name and accepts past dates', () => {
    expect(createTripInput.parse(good).name).toBe('Goa')
    expect(createTripInput.safeParse({ ...good, startDay: '2020-01-01', endDay: '2020-01-02' }).success).toBe(true)
  })
  it('refuses an empty name, a missing day, end before start and more than 60 days', () => {
    const issue = (over: object) => createTripInput.safeParse({ ...good, ...over }).error?.issues[0]?.message
    expect(issue({ name: '   ' })).toBe('Give the trip a name')
    expect(issue({ startDay: '' })).toBe('Pick a start day')
    expect(issue({ endDay: '2026-12-19' })).toBe('The end day must be on or after the start day')
    expect(issue({ endDay: '2027-02-18' })).toBe('A trip can be at most 60 days')
    expect(createTripInput.safeParse({ ...good, endDay: '2027-02-17' }).success).toBe(true)
  })
  it('caps places at 20, each up to 120 characters', () => {
    expect(tripFields.safeParse({ ...good, destinations: Array.from({ length: 21 }, (_, i) => `P${i}`) }).success).toBe(
      false,
    )
    expect(tripFields.safeParse({ ...good, destinations: ['x'.repeat(121)] }).success).toBe(false)
    expect(tripFields.safeParse({ ...good, name: 'x'.repeat(121) }).success).toBe(false)
  })
  it('a patch needs at least one field, and a date mode is only shift or trim', () => {
    expect(patchTripInput.safeParse({}).success).toBe(false)
    expect(patchTripInput.safeParse({ dateMode: 'shift' }).success).toBe(false)
    expect(patchTripInput.safeParse({ name: 'New', dateMode: 'move' }).success).toBe(false)
    expect(patchTripInput.safeParse({ startDay: '2026-12-21', dateMode: 'trim' }).success).toBe(true)
  })
  it('the form sends only the changed fields (AC-5)', () => {
    const before = {
      name: 'Goa',
      destinations: ['Panaji'],
      startDay: '2026-12-20',
      endDay: '2026-12-22',
      cover: 'ocean' as const,
    }
    expect(changedFields(before, { ...before })).toEqual({})
    expect(changedFields(before, { ...before, name: 'Goa trip', destinations: ['Panaji', 'Anjuna'] })).toEqual({
      name: 'Goa trip',
      destinations: ['Panaji', 'Anjuna'],
    })
  })
  it('a typed place is added on save, once, and never past 20', () => {
    expect(withDraft(['Kochi'], '  Munnar ', 20)).toEqual(['Kochi', 'Munnar'])
    expect(withDraft(['Kochi'], 'kochi', 20)).toEqual(['Kochi'])
    expect(withDraft(['Kochi'], '   ', 20)).toEqual(['Kochi'])
    expect(withDraft(Array(20).fill('x'), 'Munnar', 20)).toHaveLength(20)
  })
})

describe('new trip document (AC-2)', () => {
  const input = createTripInput.parse({
    id: uuidv7(),
    name: 'Goa',
    destinations: [],
    startDay: '2026-12-20',
    endDay: '2026-12-22',
    cover: 'city',
  })
  it('makes you owner with the four default categories, INR and the invite token', () => {
    const doc = newTripDoc(input, OWNER, 'b'.repeat(43), '2026-11-30T06:00:00.000Z')
    expect(doc._id).toBe(input.id)
    expect(doc.members).toEqual([{ userId: OWNER, role: 'owner', joinedAt: '2026-11-30T06:00:00.000Z' }])
    expect(doc.categories.map((c) => c.name)).toEqual(['Activity', 'Meal', 'Stay', 'Transfer'])
    expect(new Set(doc.categories.map((c) => c.id)).size).toBe(4)
    expect(doc.currency).toBe('INR')
    expect(doc.inviteToken).toBe('b'.repeat(43))
    expect(doc.days).toEqual({})
    expect(doc.stageOverride).toBeNull()
  })
  it('refuses a document the trip schema would not store', () => {
    expect(() => newTripDoc(input, OWNER, 'too short', '2026-11-30T06:00:00.000Z')).toThrow(ApiError)
  })
})

describe('trip views (AC-1, AC-4, AC-15)', () => {
  const trip = makeTrip({ startDay: '2026-11-28', endDay: '2026-12-02' })
  const profiles: Profiles = new Map([
    [OWNER, { name: 'Asha', email: 'asha@example.com', image: null }],
    [EDITOR, { name: 'Ravi', email: 'ravi@example.com', image: 'https://example.com/r.png' }],
  ])
  const now = new Date('2026-11-30T06:00:00.000Z')

  it('the card holds the first 4 members and the count', () => {
    const many = makeTrip({
      members: [OWNER, EDITOR, 'u3', 'u4', 'u5', 'u6'].map(
        (userId, i) => ({ userId, role: i === 0 ? 'owner' : 'editor', joinedAt: trip.createdAt }) as const,
      ),
    })
    const card = toTripCard(many, profiles, now)
    expect(card.memberCount).toBe(6)
    expect(card.members.map((m) => m.name)).toEqual(['Asha', 'Ravi', 'Unknown member', 'Unknown member'])
    expect(Object.keys(card)).not.toContain('inviteToken')
  })
  it('the view carries your role, the stage, the invite token and the day details (spec 0006), and the budget from spec 0015', () => {
    const view = toTripView(trip, profiles, EDITOR, now)
    expect(view.myRole).toBe('editor')
    expect(view.stage).toBe('live')
    expect(view.inviteToken).toBe(trip.inviteToken)
    expect(view.members.map((m) => [m.name, m.role])).toEqual([
      ['Asha', 'owner'],
      ['Ravi', 'editor'],
    ])
    expect(view.days).toEqual(trip.days)
    expect(view.budget).toBeNull()
    expect(
      toTripView({ ...trip, budget: { total: '5000.00', byCategory: { food: '800.00' } } }, profiles, EDITOR, now)
        .budget,
    ).toEqual({ total: '5000.00', byCategory: { food: '800.00' } })
    expect(Object.keys(view)).not.toContain('formerMembers')
  })
  it('a stranger cannot get a view', () => {
    expect(() => toTripView(trip, profiles, STRANGER, now)).toThrow(ApiError)
  })
})

describe('date change question (AC-6)', () => {
  const trip = makeTrip({ startDay: '2026-12-20', endDay: '2026-12-25', days: {} })
  const item = makeItem(trip, { startDay: '2026-12-24' })
  const unscheduled = makeItem(trip, { startDay: null })
  it('asks when the start moves and items would shift', () => {
    expect(countAffectedItems(trip, [item], '2026-12-22', '2026-12-27')).toBe(1)
  })
  it('asks when the new range drops an item', () => {
    expect(countAffectedItems(trip, [item], '2026-12-20', '2026-12-23')).toBe(1)
  })
  it('saves without asking when no scheduled item is affected', () => {
    expect(countAffectedItems(trip, [item], '2026-12-20', '2026-12-28')).toBe(0)
    expect(countAffectedItems(trip, [unscheduled], '2026-12-01', '2026-12-05')).toBe(0)
    expect(countAffectedItems(trip, [], '2026-12-01', '2026-12-05')).toBe(0)
  })
})

describe('home groups (AC-1)', () => {
  const card = (name: string, stage: TripCard['stage'], startDay: string): TripCard => ({
    id: name,
    name,
    destinations: [],
    startDay,
    endDay: startDay,
    cover: 'dusk',
    coverPhoto: null,
    stage,
    memberCount: 1,
    members: [],
  })
  it('upcoming soonest first, past latest start first, empty groups empty', () => {
    const g = groupTrips([
      card('Later', 'planning', '2027-02-01'),
      card('Old', 'completed', '2025-01-01'),
      card('Soon', 'planning', '2026-12-05'),
      card('Recent', 'completed', '2026-10-01'),
    ])
    expect(g.upcoming.map((c) => c.name)).toEqual(['Soon', 'Later'])
    expect(g.past.map((c) => c.name)).toEqual(['Recent', 'Old'])
    expect(g.now).toEqual([])
  })
})

describe('invite and delete details (AC-7, AC-12)', () => {
  it('the share text names the trip', () => {
    expect(shareText('Goa')).toBe('Join our trip Goa on Trip Album')
  })
})
