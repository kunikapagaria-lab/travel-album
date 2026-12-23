import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { applyExpensePatch, newExpenseDoc } from '../server/domain/money.js'
import { convertMoney, matchesRate, rateText } from '../shared/foreign.js'
import { CURRENCIES } from '../shared/currency.js'
import { expenseDoc } from '../shared/schema/expense.js'
import { createExpenseInput, patchExpenseInput } from '../shared/schema/money-api.js'
import { lastRateFor, parseRates, rateFor } from '../src/lib/rates-rules.js'
import { EDITOR, makeExpense, makeTrip, OWNER } from './fixtures.js'

const trip = makeTrip()
const MEMBERS = [OWNER, EDITOR]
const NOW = '2026-12-02T06:00:00.000Z'
const foreign = { currency: 'JPY' as const, amount: '3000.00', rate: '0.55' }
const shares = [
  { userId: OWNER, amount: '825.00' },
  { userId: EDITOR, amount: '825.00' },
]
const foreignExpense = () => makeExpense(trip, { amount: '1650.00', foreign, shares })
const create = (over: Record<string, unknown> = {}) =>
  createExpenseInput.parse({
    id: uuidv7(),
    amount: '1650.00',
    category: 'food',
    day: trip.startDay,
    paidBy: OWNER,
    split: { mode: 'equal', userIds: [OWNER, EDITOR] },
    foreign,
    ...over,
  })

describe('converting to the trip currency (spec 0028)', () => {
  it('rounds to the nearest 0.01', () => {
    expect(convertMoney('3000.00', '0.55')).toBe('1650.00')
    expect(convertMoney('10.00', '83.2175')).toBe('832.18')
    expect(convertMoney('1.00', '0.005')).toBe('0.01')
    expect(convertMoney('1.00', '0.0049')).toBe('0.00')
  })

  it('keeps small rates exact (dong in rupees)', () => {
    expect(convertMoney('250000.00', '0.00338983')).toBe('847.46')
  })

  it('checks an amount against its rate', () => {
    expect(matchesRate('1650.00', { currency: 'JPY', amount: '3000.00', rate: '0.55' })).toBe(true)
    expect(matchesRate('1650.01', { currency: 'JPY', amount: '3000.00', rate: '0.55' })).toBe(false)
  })

  it('accepts a rate with up to 8 decimals and refuses zero and nonsense', () => {
    for (const ok of ['0.55', '83', '0.00000001', '270.123']) expect(rateText.safeParse(ok).success).toBe(true)
    for (const bad of ['0', '0.0', '-1', '1,5', 'abc', '', '1.123456789', '1234567'])
      expect(rateText.safeParse(bad).success).toBe(false)
  })

  it('lists the currencies a group may pay in, each once', () => {
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length)
    for (const c of ['INR', 'USD', 'AED', 'JPY', 'IDR', 'VND', 'THB']) expect(CURRENCIES).toContain(c)
  })
})

describe('an expense in another currency', () => {
  it('is stored in the trip currency with what was paid and the rate', () => {
    const doc = newExpenseDoc(create(), trip._id, OWNER, MEMBERS, NOW, 'INR')
    expect(doc.amount).toBe('1650.00')
    expect(doc.foreign).toEqual(foreign)
    expect(doc.shares).toEqual([
      { userId: OWNER, amount: '825.00' },
      { userId: EDITOR, amount: '825.00' },
    ])
    expect(expenseDoc.safeParse(doc).success).toBe(true)
  })

  it('an ordinary expense has no foreign part', () => {
    const doc = newExpenseDoc(create({ foreign: undefined, amount: '100' }), trip._id, OWNER, MEMBERS, NOW, 'INR')
    expect(doc.foreign).toBeUndefined()
    expect('foreign' in doc).toBe(false)
  })

  it('refuses an amount that is not what the rate gives', () => {
    expect(() => newExpenseDoc(create({ amount: '1700.00' }), trip._id, OWNER, MEMBERS, NOW, 'INR')).toThrow(
      /doesn't match/,
    )
  })

  it("refuses the trip's own currency as the other one", () => {
    const same = create({ foreign: { ...foreign, currency: 'INR' } })
    expect(() => newExpenseDoc(same, trip._id, OWNER, MEMBERS, NOW, 'INR')).toThrow(/trip's currency/)
  })

  it('refuses a stored expense whose amount and rate disagree', () => {
    const doc = newExpenseDoc(create(), trip._id, OWNER, MEMBERS, NOW, 'INR')
    expect(expenseDoc.safeParse({ ...doc, amount: '1700.00' }).success).toBe(false)
  })

  it('a new amount and rate together change it, and shares follow the new total', () => {
    const base = foreignExpense()
    const patch = patchExpenseInput.parse({
      amount: '1800.00',
      foreign: { currency: 'JPY', amount: '3000.00', rate: '0.6' },
    })
    const next = applyExpensePatch(base, patch, OWNER, MEMBERS, NOW, 'INR')
    expect(next.amount).toBe('1800.00')
    expect(next.foreign?.rate).toBe('0.6')
    expect(next.shares.map((s) => s.amount)).toEqual(['900.00', '900.00'])
  })

  it('changing only the amount of a foreign expense is refused, because the rate no longer gives it', () => {
    const base = foreignExpense()
    expect(() => applyExpensePatch(base, { amount: '1800.00' }, OWNER, MEMBERS, NOW, 'INR')).toThrow(/doesn't match/)
  })

  it('null goes back to the trip currency', () => {
    const base = foreignExpense()
    const next = applyExpensePatch(base, { foreign: null, amount: '1500.00' }, OWNER, MEMBERS, NOW, 'INR')
    expect(next.foreign).toBeUndefined()
    expect(next.amount).toBe('1500.00')
  })

  it('changing other fields leaves what was paid alone', () => {
    const base = foreignExpense()
    const next = applyExpensePatch(base, { title: 'Ramen' }, OWNER, MEMBERS, NOW, 'INR')
    expect(next.foreign).toEqual(foreign)
    expect(next.amount).toBe('1650.00')
  })
})

describe('exchange rate list', () => {
  const answer = {
    date: '2026-12-23',
    inr: { aed: 0.04, jpy: 2, vnd: 295.6, usd: 0.0107, '1inch': 0.2, btc: 0.0000001, bad: 'x', eur: -1 },
  }

  it('keeps only the currencies the app uses, with a usable number', () => {
    const table = parseRates(answer, 'INR')
    expect(table?.date).toBe('2026-12-23')
    expect(Object.keys(table?.perUnit ?? {}).sort()).toEqual(['AED', 'JPY', 'USD', 'VND'])
  })

  it('turns "units per rupee" into "rupees per unit"', () => {
    const table = parseRates(answer, 'INR')
    expect(rateFor(table, 'JPY')).toBe('0.5')
    expect(rateFor(table, 'AED')).toBe('25')
    expect(rateFor(table, 'VND')).toBe('0.00338295')
    expect(rateFor(table, 'KRW')).toBeNull()
    expect(rateFor(null, 'JPY')).toBeNull()
  })

  it('refuses an answer it cannot read', () => {
    expect(parseRates(null, 'INR')).toBeNull()
    expect(parseRates({ date: '2026-12-23' }, 'INR')).toBeNull()
    expect(parseRates({ date: '2026-12-23', inr: { eur: 'x' } }, 'INR')).toBeNull()
    expect(parseRates({ inr: { aed: 0.04 } }, 'INR')).toBeNull()
  })

  it('offers the rate of the newest expense in that currency', () => {
    const rows = [
      { createdAt: '2026-12-01T00:00:00Z', foreign: { currency: 'JPY', rate: '0.5' } },
      { createdAt: '2026-12-03T00:00:00Z', foreign: { currency: 'JPY', rate: '0.55' } },
      { createdAt: '2026-12-04T00:00:00Z', foreign: { currency: 'AED', rate: '25' } },
      { createdAt: '2026-12-05T00:00:00Z' },
    ]
    expect(lastRateFor(rows, 'JPY')).toBe('0.55')
    expect(lastRateFor(rows, 'THB')).toBeNull()
  })
})
