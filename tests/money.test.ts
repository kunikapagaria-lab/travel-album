import { describe, expect, it } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import {
  applyExpensePatch,
  assertCanChange,
  newExpenseDoc,
  newSettlementDoc,
  sharesFor,
} from '../server/domain/money.js'
import { balances, suggestedPayments } from '../shared/balances.js'
import { splitEqual, sumMoney } from '../shared/money.js'
import { COLLECTIONS, toExpenseView } from '../shared/schema/index.js'
import {
  budgetInput,
  createExpenseInput,
  createSettlementInput,
  patchExpenseInput,
} from '../shared/schema/money-api.js'
import {
  budgetLeft,
  canChangeExpense,
  canDeleteSettlement,
  canRecordSettlement,
  defaultExpenseDay,
  expenseTitle,
  spentByCategory,
  totalSpent,
} from '../shared/spend.js'
import { EDITOR, makeExpense, makeSettlement, makeTrip, OWNER, STRANGER } from './fixtures.js'

const trip = makeTrip()
const MEMBERS = [OWNER, EDITOR]
const NOW = '2026-12-02T06:00:00.000Z'
const parseCreate = (over: Record<string, unknown> = {}) =>
  createExpenseInput.parse({
    id: uuidv7(),
    amount: '100',
    category: 'food',
    day: trip.startDay,
    paidBy: OWNER,
    split: { mode: 'equal', userIds: [OWNER, EDITOR] },
    ...over,
  })

describe('equal split rounding (spec 0015, AC-5)', () => {
  const sum = (x: { amount: string }[]) => sumMoney(x.map((s) => s.amount))
  it('gives leftover cents to the earliest listed people', () => {
    expect(splitEqual('100.00', ['a', 'b', 'c']).map((s) => s.amount)).toEqual(['33.34', '33.33', '33.33'])
    expect(splitEqual('0.01', ['a', 'b', 'c']).map((s) => s.amount)).toEqual(['0.01', '0.00', '0.00'])
    expect(splitEqual('10.00', ['a']).map((s) => s.amount)).toEqual(['10.00'])
  })
  it('always adds up exactly and differs by at most one cent', () => {
    for (const [amount, n] of [
      ['100.00', 7],
      ['99.99', 4],
      ['1.00', 3],
      ['123456789.99', 20],
    ] as const) {
      const shares = splitEqual(
        amount,
        Array.from({ length: n }, (_, i) => `u${i}`),
      )
      expect(sum(shares)).toBe(amount)
      const cents = shares.map((s) => Number(s.amount.replace('.', '')))
      expect(Math.max(...cents) - Math.min(...cents)).toBeLessThanOrEqual(1)
    }
  })
})

describe('balances and suggested payments (AC-12, AC-13)', () => {
  const A = 'a'
  const B = 'b'
  const C = 'c'
  const dinner = { paidBy: A, amount: '100.00', shares: splitEqual('100.00', [A, B, C]) }

  it('nets are paid minus shares and add up to zero', () => {
    const nets = balances([dinner], [])
    expect(nets.get(A)).toBe('66.66')
    expect(nets.get(B)).toBe('-33.33')
    expect(nets.get(C)).toBe('-33.33')
    expect(sumMoney([...nets.values()])).toBe('0.00')
  })
  it('suggests the fewest payments, ties by user id', () => {
    expect(suggestedPayments(balances([dinner], []))).toEqual([
      { from: B, to: A, amount: '33.33' },
      { from: C, to: A, amount: '33.33' },
    ])
  })
  it('a recorded payment moves balances; paying everything empties the list', () => {
    const paid = [
      { fromUserId: B, toUserId: A, amount: '33.33' },
      { fromUserId: C, toUserId: A, amount: '33.33' },
    ]
    expect(suggestedPayments(balances([dinner], paid.slice(0, 1)))).toEqual([{ from: C, to: A, amount: '33.33' }])
    expect(suggestedPayments(balances([dinner], paid))).toEqual([])
    expect(balances([dinner], paid).get(A)).toBe('0.00')
  })
  it('paying more or less than suggested recalculates from the new balances', () => {
    const nets = balances([dinner], [{ fromUserId: B, toUserId: A, amount: '50.00' }])
    expect(nets.get(B)).toBe('16.67')
    expect(suggestedPayments(nets)).toEqual([
      { from: C, to: B, amount: '16.67' },
      { from: C, to: A, amount: '16.66' },
    ])
  })
  it('matches the largest debt with the largest credit and never makes more than people minus one payments', () => {
    const expenses = [
      { paidBy: 'a', amount: '90.00', shares: splitEqual('90.00', ['a', 'b', 'c', 'd']) },
      { paidBy: 'b', amount: '40.00', shares: splitEqual('40.00', ['a', 'b', 'c', 'd']) },
    ]
    const pays = suggestedPayments(balances(expenses, []))
    expect(pays.length).toBeLessThanOrEqual(3)
    // Applying the suggestions as payments brings everyone to zero.
    const after = balances(
      expenses,
      pays.map((p) => ({ fromUserId: p.from, toUserId: p.to, amount: p.amount })),
    )
    expect([...after.values()].every((v) => v === '0.00')).toBe(true)
  })
  it('a person who left still takes part', () => {
    const nets = balances([{ paidBy: 'gone', amount: '50.00', shares: splitEqual('50.00', ['gone', A]) }], [])
    expect(suggestedPayments(nets)).toEqual([{ from: A, to: 'gone', amount: '25.00' }])
  })
})

describe('request schemas (AC-3, AC-6)', () => {
  it('normalises amounts and refuses what is not money', () => {
    expect(parseCreate({ amount: '100' }).amount).toBe('100.00')
    expect(parseCreate({ amount: '100.5' }).amount).toBe('100.50')
    for (const bad of ['0', '0.00', '-5', '1.234', 'abc', '', '1234567890']) {
      expect(
        createExpenseInput.safeParse({
          id: uuidv7(),
          amount: bad,
          category: 'food',
          day: trip.startDay,
          paidBy: OWNER,
          split: { mode: 'equal', userIds: [OWNER] },
        }).success,
        bad,
      ).toBe(false)
    }
  })
  it('needs at least one sharer and no repeats; title and notes are optional', () => {
    expect(
      createExpenseInput.safeParse({
        id: uuidv7(),
        amount: '5',
        category: 'food',
        day: trip.startDay,
        paidBy: OWNER,
        split: { mode: 'equal', userIds: [] },
      }).success,
    ).toBe(false)
    expect(
      createExpenseInput.safeParse({
        id: uuidv7(),
        amount: '5',
        category: 'food',
        day: trip.startDay,
        paidBy: OWNER,
        split: { mode: 'equal', userIds: [OWNER, OWNER] },
      }).success,
    ).toBe(false)
    expect(parseCreate().notes).toBe('')
    expect(parseCreate().title).toBeUndefined()
  })
  it('a patch needs something to change; a payment needs a positive amount', () => {
    expect(patchExpenseInput.safeParse({}).success).toBe(false)
    expect(
      createSettlementInput.safeParse({ id: uuidv7(), fromUserId: OWNER, toUserId: EDITOR, amount: '0' }).success,
    ).toBe(false)
  })
  it('the budget takes optional amounts; a missing key means not set', () => {
    expect(budgetInput.parse({})).toEqual({ total: null, byCategory: {} })
    expect(budgetInput.parse({ total: '5000', byCategory: { food: '800.5' } })).toEqual({
      total: '5000.00',
      byCategory: { food: '800.50' },
    })
    expect(budgetInput.safeParse({ total: '0' }).success).toBe(false)
  })
})

describe('newExpenseDoc and sharesFor (AC-3, AC-4, AC-19)', () => {
  it('a blank title is saved as the category label', () => {
    expect(newExpenseDoc(parseCreate({ title: '   ' }), trip._id, OWNER, MEMBERS, NOW).title).toBe('Food')
    expect(newExpenseDoc(parseCreate({ title: 'Taxi', category: 'travel' }), trip._id, OWNER, MEMBERS, NOW).title).toBe(
      'Taxi',
    )
    expect(expenseTitle(undefined, 'stay')).toBe('Stay')
  })
  it('stores equal splits as shares and records who logged it', () => {
    const d = newExpenseDoc(
      parseCreate({ amount: '100', split: { mode: 'equal', userIds: [EDITOR, OWNER] } }),
      trip._id,
      OWNER,
      MEMBERS,
      NOW,
    )
    expect(d).toMatchObject({ splitMode: 'equal', createdBy: OWNER })
    expect(d.shares).toEqual([
      { userId: EDITOR, amount: '50.00' },
      { userId: OWNER, amount: '50.00' },
    ])
  })
  it('exact shares must add up to the total exactly', () => {
    const ok = {
      mode: 'exact' as const,
      shares: [
        { userId: OWNER, amount: '60.00' },
        { userId: EDITOR, amount: '40.00' },
      ],
    }
    expect(sharesFor('100.00', ok).shares).toHaveLength(2)
    const bad = {
      mode: 'exact' as const,
      shares: [
        { userId: OWNER, amount: '60.00' },
        { userId: EDITOR, amount: '39.99' },
      ],
    }
    expect(() => sharesFor('100.00', bad)).toThrow(/add up to 99.99, not 100.00/)
  })
  it('the payer and every sharer must be current members', () => {
    expect(() => newExpenseDoc(parseCreate({ paidBy: STRANGER }), trip._id, OWNER, MEMBERS, NOW)).toThrow(
      /not on this trip/,
    )
    expect(() =>
      newExpenseDoc(
        parseCreate({ split: { mode: 'equal', userIds: [OWNER, STRANGER] } }),
        trip._id,
        OWNER,
        MEMBERS,
        NOW,
      ),
    ).toThrow(/not on this trip/)
  })
})

describe('applyExpensePatch (AC-7, AC-19, AC-24)', () => {
  const base = makeExpense(trip)
  it('changes only the fields sent', () => {
    const next = applyExpensePatch(base, { title: 'Late dinner' }, EDITOR, MEMBERS, NOW)
    expect(next).toMatchObject({ title: 'Late dinner', amount: '100.00', category: 'food', updatedBy: EDITOR })
    expect(next.shares).toEqual(base.shares)
  })
  it('a new amount on an equal split is shared again among the same people', () => {
    const next = applyExpensePatch(base, { amount: '101.00' }, OWNER, MEMBERS, NOW)
    expect(next.shares).toEqual([
      { userId: OWNER, amount: '50.50' },
      { userId: EDITOR, amount: '50.50' },
    ])
  })
  it('a new amount on an exact split needs new exact shares', () => {
    const exact = makeExpense(trip, {
      splitMode: 'exact',
      shares: [
        { userId: OWNER, amount: '70.00' },
        { userId: EDITOR, amount: '30.00' },
      ],
    })
    expect(() => applyExpensePatch(exact, { amount: '120.00' }, OWNER, MEMBERS, NOW)).toThrow(/exact amounts again/)
    const split = {
      mode: 'exact' as const,
      shares: [
        { userId: OWNER, amount: '80.00' },
        { userId: EDITOR, amount: '40.00' },
      ],
    }
    expect(applyExpensePatch(exact, { amount: '120.00', split }, OWNER, MEMBERS, NOW).amount).toBe('120.00')
  })
  it('a person who left may stay on the expense, but a new non member is refused', () => {
    const old = makeExpense(trip, {
      paidBy: 'gone',
      shares: [
        { userId: 'gone', amount: '50.00' },
        { userId: OWNER, amount: '50.00' },
      ],
    })
    expect(applyExpensePatch(old, { title: 'Fixed' }, OWNER, MEMBERS, NOW).paidBy).toBe('gone')
    expect(applyExpensePatch(old, { paidBy: 'gone', notes: 'x' }, OWNER, MEMBERS, NOW).paidBy).toBe('gone')
    expect(() => applyExpensePatch(old, { paidBy: STRANGER }, OWNER, MEMBERS, NOW)).toThrow(/not on this trip/)
  })
})

describe('rights (AC-7, AC-14, AC-15, AC-18)', () => {
  it('only whoever logged an expense, or the owner, may change it', () => {
    const e = makeExpense(trip, { createdBy: EDITOR })
    expect(canChangeExpense(e, EDITOR, 'editor')).toBe(true)
    expect(canChangeExpense(e, OWNER, 'owner')).toBe(true)
    expect(canChangeExpense(makeExpense(trip, { createdBy: OWNER }), EDITOR, 'editor')).toBe(false)
    expect(() => assertCanChange(makeExpense(trip, { createdBy: OWNER }), EDITOR, 'editor')).toThrow(
      /Only whoever logged it/,
    )
  })
  it('payments are recorded by the payer, the receiver or the owner, and deleted by them or the recorder', () => {
    const s = { fromUserId: EDITOR, toUserId: OWNER, createdBy: 'third' }
    expect(canRecordSettlement(s, EDITOR, 'editor')).toBe(true)
    expect(canRecordSettlement(s, STRANGER, 'editor')).toBe(false)
    expect(canRecordSettlement({ fromUserId: 'gone', toUserId: EDITOR }, OWNER, 'owner')).toBe(true)
    expect(canDeleteSettlement(s, 'third', 'editor')).toBe(true)
    expect(canDeleteSettlement(s, STRANGER, 'editor')).toBe(false)
  })
})

describe('newSettlementDoc (AC-14, AC-16, AC-19)', () => {
  const input = { id: uuidv7(), fromUserId: EDITOR, toUserId: OWNER, amount: '10.00' }
  const known = [OWNER, EDITOR, 'gone']
  it('needs two different people who are on or were on the trip', () => {
    expect(() => newSettlementDoc({ ...input, toUserId: EDITOR }, trip._id, EDITOR, 'editor', known, NOW)).toThrow(
      /two different people/,
    )
    expect(() => newSettlementDoc({ ...input, toUserId: STRANGER }, trip._id, EDITOR, 'editor', known, NOW)).toThrow(
      /not on this trip/,
    )
  })
  it('the caller must be the payer, the receiver or the owner, who may record for a person who left', () => {
    expect(() =>
      newSettlementDoc(
        { ...input, fromUserId: 'gone', toUserId: EDITOR },
        trip._id,
        STRANGER,
        'editor',
        [...known, STRANGER],
        NOW,
      ),
    ).toThrow(/Only the person paying/)
    expect(
      newSettlementDoc({ ...input, fromUserId: 'gone', toUserId: EDITOR }, trip._id, OWNER, 'owner', known, NOW),
    ).toMatchObject({ fromUserId: 'gone', createdBy: OWNER })
  })
})

describe('budget numbers (AC-9, AC-11)', () => {
  const ex = [
    makeExpense(trip, { amount: '100.00', category: 'food' }),
    makeExpense(trip, { amount: '250.50', category: 'stay' }),
    makeExpense(trip, { amount: '49.50', category: 'food' }),
  ].map(toExpenseView)
  it('sums spent by category and overall', () => {
    expect(spentByCategory(ex)).toMatchObject({ food: '149.50', stay: '250.50', travel: '0.00' })
    expect(totalSpent(ex)).toBe('400.00')
  })
  it('says left or over by', () => {
    expect(budgetLeft('500.00', '400.00')).toEqual({ left: '100.00', over: false })
    expect(budgetLeft('300.00', '400.00')).toEqual({ left: '100.00', over: true })
  })
  it('the default day is today inside the trip, else the first day', () => {
    expect(defaultExpenseDay('2026-12-10', '2026-12-15', '2026-12-12')).toBe('2026-12-12')
    expect(defaultExpenseDay('2026-12-10', '2026-12-15', '2026-12-01')).toBe('2026-12-10')
    expect(defaultExpenseDay('2026-12-10', '2026-12-15', '2026-12-20')).toBe('2026-12-10')
  })
})

describe('registration (spec 0015)', () => {
  it('expenses and settlements are trip scoped, not personal, so trip delete covers them', () => {
    expect(COLLECTIONS.expenses).toMatchObject({ tripScoped: true, personal: false })
    expect(COLLECTIONS.settlements).toMatchObject({ tripScoped: true, personal: false })
  })
  it('no money field is ever public', () => {
    expect(Object.values(COLLECTIONS.expenses.privacy)).not.toContain('public')
    expect(Object.values(COLLECTIONS.settlements.privacy)).not.toContain('public')
  })
  it('a view drops the trip id and renames the id', () => {
    const v = toExpenseView(makeExpense(trip))
    expect(Object.keys(v)).not.toContain('tripId')
    expect(Object.keys(v)).not.toContain('_id')
    expect(v.id).toBeTruthy()
    expect(makeSettlement(trip).amount).toBe('10.00')
  })
})
