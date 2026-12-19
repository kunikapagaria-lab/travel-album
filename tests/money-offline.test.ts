import { QueryClient } from '@tanstack/react-query'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { v7 as uuidv7 } from 'uuid'
import { toTripView } from '../server/domain/trip-view.js'
import { LIMITS } from '../shared/limits.js'
import { toExpenseView, toSettlementView, type MoneyView } from '../shared/schema/index.js'
import { ApiRequestError } from '../src/lib/api-error.js'
import {
  applyCreateExpense,
  applyCreateSettlement,
  applyDeleteExpense,
  applyDeleteSettlement,
  applyUpdateExpense,
} from '../src/lib/optimistic.js'
import { EDITOR, makeExpense, makeSettlement, makeTrip, OWNER, STRANGER } from './fixtures.js'

/** Spec 0015, AC-22: money changes show at once on the phone, built by the same rules as the server. */

let signedIn = OWNER
beforeAll(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ id: signedIn, name: 'Someone', email: 'a@example.com', image: null }),
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})

const trip = makeTrip()
const profiles = new Map([
  [OWNER, { name: 'Asha', email: 'asha@example.com', image: null }],
  [EDITOR, { name: 'Ravi', email: null, image: null }],
])

function clientWith(money: Partial<MoneyView> = {}, as: string = OWNER) {
  signedIn = as
  const qc = new QueryClient()
  qc.setQueryData(['trip', trip._id], toTripView(trip, profiles, as))
  qc.setQueryData<MoneyView>(['money', trip._id], { expenses: [], settlements: [], formerMembers: [], ...money })
  return qc
}
const money = (qc: QueryClient) => qc.getQueryData<MoneyView>(['money', trip._id])!
const input = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  amount: '100',
  category: 'food' as const,
  day: trip.startDay,
  paidBy: OWNER,
  split: { mode: 'equal' as const, userIds: [OWNER, EDITOR] },
  ...over,
})

describe('expenses on the phone (spec 0015, AC-22)', () => {
  it('a new expense shows at once with its shares and the default title', () => {
    const qc = clientWith()
    applyCreateExpense(qc, trip._id, input())
    expect(money(qc).expenses[0]).toMatchObject({
      title: 'Food',
      amount: '100.00',
      splitMode: 'equal',
      createdBy: OWNER,
    })
    expect(money(qc).expenses[0]!.shares).toEqual([
      { userId: OWNER, amount: '50.00' },
      { userId: EDITOR, amount: '50.00' },
    ])
  })

  it('sending the same id twice leaves one expense', () => {
    const qc = clientWith()
    const i = input()
    applyCreateExpense(qc, trip._id, i)
    applyCreateExpense(qc, trip._id, i)
    expect(money(qc).expenses).toHaveLength(1)
  })

  it('refuses what the server would: zero, a stranger as payer, shares that do not add up', () => {
    const qc = clientWith()
    expect(() => applyCreateExpense(qc, trip._id, input({ amount: '0' }))).toThrow(ApiRequestError)
    expect(() => applyCreateExpense(qc, trip._id, input({ paidBy: STRANGER }))).toThrow(ApiRequestError)
    const bad = {
      mode: 'exact',
      shares: [
        { userId: OWNER, amount: '60' },
        { userId: EDITOR, amount: '39.99' },
      ],
    }
    expect(() => applyCreateExpense(qc, trip._id, input({ split: bad }))).toThrow(/add up to 99.99, not 100.00/)
    expect(money(qc).expenses).toEqual([])
  })

  it('refuses the 1001st expense', () => {
    const many = Array.from({ length: LIMITS.expenses }, () => toExpenseView(makeExpense(trip)))
    const qc = clientWith({ expenses: many })
    expect(() => applyCreateExpense(qc, trip._id, input())).toThrow(/already has 1000 expenses/)
    expect(money(qc).expenses).toHaveLength(LIMITS.expenses)
  })

  it('an edit changes only what is sent and shares an equal split again', () => {
    const doc = makeExpense(trip)
    const qc = clientWith({ expenses: [toExpenseView(doc)] })
    applyUpdateExpense(qc, trip._id, doc._id, { amount: '101' })
    expect(money(qc).expenses[0]).toMatchObject({ amount: '101.00', title: 'Dinner', category: 'food' })
    expect(money(qc).expenses[0]!.shares.map((s) => s.amount)).toEqual(['50.50', '50.50'])
  })

  it('only whoever logged it or the owner may edit or delete', () => {
    const doc = makeExpense(trip, { createdBy: OWNER })
    const qc = clientWith({ expenses: [toExpenseView(doc)] }, EDITOR)
    // The trip view was built for an editor, so myRole is editor.
    expect(() => applyUpdateExpense(qc, trip._id, doc._id, { title: 'Mine now' })).toThrow(/Only whoever logged it/)
    expect(() => applyDeleteExpense(qc, trip._id, doc._id)).toThrow(/Only whoever logged it/)
    expect(money(qc).expenses[0]!.title).toBe('Dinner')
  })

  it('an edit to an expense that is gone changes nothing; a delete removes it', () => {
    const doc = makeExpense(trip)
    const qc = clientWith({ expenses: [toExpenseView(doc)] })
    applyUpdateExpense(qc, trip._id, uuidv7(), { title: 'x' })
    expect(money(qc).expenses).toHaveLength(1)
    applyDeleteExpense(qc, trip._id, doc._id)
    expect(money(qc).expenses).toEqual([])
  })
})

describe('payments on the phone (AC-14, AC-15, AC-22)', () => {
  const pay = (over: Record<string, unknown> = {}) => ({
    id: uuidv7(),
    fromUserId: OWNER,
    toUserId: EDITOR,
    amount: '25',
    ...over,
  })

  it('a payment shows at once and the same id twice leaves one', () => {
    const qc = clientWith()
    const p = pay()
    applyCreateSettlement(qc, trip._id, p)
    applyCreateSettlement(qc, trip._id, p)
    expect(money(qc).settlements).toHaveLength(1)
    expect(money(qc).settlements[0]).toMatchObject({ amount: '25.00', fromUserId: OWNER })
  })

  it("refuses the same person, a stranger, and someone else's payment", () => {
    const qc = clientWith({}, EDITOR)
    expect(() => applyCreateSettlement(qc, trip._id, pay({ toUserId: OWNER, fromUserId: OWNER }))).toThrow(
      ApiRequestError,
    )
    expect(() => applyCreateSettlement(qc, trip._id, pay({ fromUserId: STRANGER, toUserId: EDITOR }))).toThrow(
      ApiRequestError,
    )
    // Neither side is the signed in editor, and an editor is not the owner.
    const both = clientWith({ formerMembers: [{ userId: 'gone', name: 'Meera' }] }, EDITOR)
    expect(() => applyCreateSettlement(both, trip._id, pay({ fromUserId: 'gone', toUserId: OWNER }))).toThrow(
      /Only the person paying/,
    )
  })

  it('the owner can record for a person who left', () => {
    const qc = clientWith({ formerMembers: [{ userId: 'gone', name: 'Meera' }] })
    applyCreateSettlement(qc, trip._id, pay({ fromUserId: 'gone', toUserId: EDITOR }))
    expect(money(qc).settlements[0]!.fromUserId).toBe('gone')
  })

  it('delete is for the people in it, the recorder and the owner', () => {
    const between = makeSettlement(trip, { fromUserId: 'gone', toUserId: 'other', createdBy: OWNER })
    const editor = clientWith({ settlements: [toSettlementView(between)] }, EDITOR)
    expect(() => applyDeleteSettlement(editor, trip._id, between._id)).toThrow(/Only the people in this payment/)
    expect(money(editor).settlements).toHaveLength(1)
    const owner = clientWith({ settlements: [toSettlementView(between)] })
    applyDeleteSettlement(owner, trip._id, between._id)
    expect(money(owner).settlements).toEqual([])
  })
})
