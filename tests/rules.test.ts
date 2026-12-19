import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COLLECTIONS } from '../shared/schema/index.js'
import { assertMember, assertOwnerAllowed } from '../server/domain/membership-rules.js'
import { planReschedule } from '../server/domain/reschedule-plan.js'
import { ApiError } from '../server/errors.js'
import { EDITOR, makeContact, makeItem, makeTrip, OWNER, STRANGER } from './fixtures.js'

const codeOf = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof ApiError ? e.code : 'other'
  }
  return 'ok'
}

describe('AC-2: membership rule', () => {
  const trip = makeTrip()
  it('lets members in, refuses strangers with 403 and a missing trip with 404', () => {
    expect(codeOf(() => assertMember(trip, EDITOR))).toBe('ok')
    expect(codeOf(() => assertMember(trip, STRANGER))).toBe('forbidden')
    expect(codeOf(() => assertMember(null, OWNER))).toBe('not_found')
  })
  it('refuses owner only actions to an editor', () => {
    expect(codeOf(() => assertMember(trip, OWNER, { role: 'owner' }))).toBe('ok')
    expect(codeOf(() => assertMember(trip, EDITOR, { role: 'owner' }))).toBe('forbidden')
  })
})

describe('AC-10: private records', () => {
  it('only allows writing shared or your own private records', () => {
    expect(codeOf(() => assertOwnerAllowed(null, OWNER))).toBe('ok')
    expect(codeOf(() => assertOwnerAllowed(OWNER, OWNER))).toBe('ok')
    expect(codeOf(() => assertOwnerAllowed(EDITOR, OWNER))).toBe('forbidden')
  })

  it('never uses a personal collection, or db.collection, outside the allowed modules', () => {
    const personal = Object.entries(COLLECTIONS)
      .filter(([, c]) => c.personal)
      .map(([n]) => n)
    const files: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) walk(p)
        else if (p.endsWith('.ts')) files.push(p.replace(/\\/g, '/'))
      }
    }
    walk('server')
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      if (!['server/collections.ts', 'server/indexes.ts'].includes(file)) {
        expect(src, `${file} reaches the database directly`).not.toMatch(/db\.collection\(/)
      }
      if (file !== 'server/membership.ts' && file !== 'server/collections.ts') {
        for (const name of personal) {
          expect(src, `${file} uses personal collection ${name}`).not.toMatch(
            new RegExp(`collection\\(['"]${name}['"]\\)`),
          )
        }
      }
    }
  })
})

describe('AC-7: trip scoped registry', () => {
  it('registers every collection whose documents carry a tripId', () => {
    for (const [name, c] of Object.entries(COLLECTIONS)) {
      const schema = c.schema as unknown as {
        shape?: Record<string, unknown>
        options?: { shape: Record<string, unknown> }[]
      }
      const shape = schema.shape ?? schema.options?.[0]?.shape ?? {}
      expect(c.tripScoped, `${name} has tripId but is not trip scoped`).toBe('tripId' in shape)
    }
  })
})

describe('AC-6: trip date changes', () => {
  const trip = makeTrip({
    startDay: '2026-12-20',
    endDay: '2026-12-25',
    days: { '2026-12-21': { title: 'Munnar' }, '2026-12-25': { title: 'Last day' } },
  })
  const day5 = makeItem(trip, { startDay: '2026-12-24', startAt: '2026-12-24T04:00:00.000Z' })
  const day6 = makeItem(trip, { startDay: '2026-12-25' })
  const spanning = makeItem(trip, {
    startDay: '2026-12-22',
    endDay: '2026-12-24',
    startAt: '2026-12-22T04:00:00.000Z',
    endAt: '2026-12-24T10:00:00.000Z',
  })
  const spanToLast = makeItem(trip, { startDay: '2026-12-23', endDay: '2026-12-25' })
  const kept = makeItem(trip, { startDay: '2026-12-21' })
  const unscheduled = makeItem(trip, { startDay: null })
  const contactDay6 = makeContact(trip, { link: { kind: 'day', day: '2026-12-25' } })
  const contactDay2 = makeContact(trip, { link: { kind: 'day', day: '2026-12-21' } })
  const all = [day5, day6, spanning, spanToLast, kept, unscheduled]

  it('trim: moves items to Not scheduled, clamps spans, drops removed day titles and links, deletes nothing', () => {
    const plan = planReschedule(trip, all, [contactDay6, contactDay2], '2026-12-20', '2026-12-23', 'trim')
    const byId = new Map(plan.items.map((p) => [p._id, p.set]))
    const cleared = { startDay: null, endDay: null, startAt: null, endAt: null }
    expect(byId.get(day5._id)).toEqual(cleared)
    expect(byId.get(day6._id)).toEqual(cleared)
    expect(byId.get(spanning._id)).toEqual({
      startDay: '2026-12-22',
      endDay: '2026-12-23',
      startAt: '2026-12-22T04:00:00.000Z',
      endAt: null,
    })
    expect(byId.get(spanToLast._id)).toEqual({ startDay: '2026-12-23', endDay: null, startAt: null, endAt: null })
    expect(byId.has(kept._id)).toBe(false)
    expect(byId.has(unscheduled._id)).toBe(false)
    expect(plan.movedToNotScheduled).toBe(2)
    expect(plan.trip.days).toEqual({ '2026-12-21': { title: 'Munnar' } })
    expect(plan.contacts).toEqual([{ _id: contactDay6._id, link: null }])
  })

  it('shift: moves items, times, titles and links together', () => {
    const plan = planReschedule(trip, all, [contactDay2], '2026-12-22', '2026-12-27', 'shift')
    const byId = new Map(plan.items.map((p) => [p._id, p.set]))
    expect(byId.get(spanning._id)).toEqual({
      startDay: '2026-12-24',
      endDay: '2026-12-26',
      startAt: '2026-12-24T04:00:00.000Z',
      endAt: '2026-12-26T10:00:00.000Z',
    })
    expect(byId.get(kept._id)?.startDay).toBe('2026-12-23')
    expect(byId.has(unscheduled._id)).toBe(false)
    expect(plan.movedToNotScheduled).toBe(0)
    expect(plan.trip.days).toEqual({ '2026-12-23': { title: 'Munnar' }, '2026-12-27': { title: 'Last day' } })
    expect(plan.contacts).toEqual([{ _id: contactDay2._id, link: { kind: 'day', day: '2026-12-23' } }])
  })

  it('refuses an end before the start, or more than 60 days', () => {
    expect(codeOf(() => planReschedule(trip, [], [], '2026-12-20', '2026-12-19', 'trim'))).toBe('validation_error')
    expect(codeOf(() => planReschedule(trip, [], [], '2026-12-20', '2027-03-01', 'trim'))).toBe('validation_error')
  })
})
