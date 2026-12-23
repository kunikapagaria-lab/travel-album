import { z } from 'zod'
import { rateText } from '../foreign.js'
import { currency } from '../currency.js'
import { compareMoney, moneyInput } from '../money.js'
import { CAPS, day, userId, uuid } from '../primitives.js'
import { EXPENSE_NOTES_CAP, MAX_SHARERS, type ExpenseDoc } from './expense.js'
import type { SettlementDoc } from './settlement.js'
import { spendCategory } from './trip.js'

/**
 * Request bodies and response shapes for the money API (spec 0015). The app
 * checks the same schemas before it sends.
 */

/** An amount people type: more than 0, at most 9 digits and 2 decimals (AC-6). */
export const positiveMoney = moneyInput.refine((a) => compareMoney(a, '0.00') > 0, 'Enter an amount more than 0')

const sharerIds = z
  .array(userId)
  .min(1, 'Pick at least one person to share it')
  .max(MAX_SHARERS)
  .refine((ids) => new Set(ids).size === ids.length, 'A person is listed twice')

/** How an expense is shared (AC-4): equally among the people listed, or by exact amounts. */
export const splitInput = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('equal'), userIds: sharerIds }),
  z.object({
    mode: z.literal('exact'),
    shares: z
      .array(z.object({ userId, amount: positiveMoney }))
      .min(1, 'Pick at least one person to share it')
      .max(MAX_SHARERS)
      .refine((s) => new Set(s.map((x) => x.userId)).size === s.length, 'A person is listed twice'),
  }),
])
export type SplitInput = z.input<typeof splitInput>

/** What was paid in another currency (spec 0028). The expense's `amount` is its result at the rate, in the trip's currency. */
export const foreignInput = z.object({ currency, amount: positiveMoney, rate: rateText })
export type ForeignInput = z.input<typeof foreignInput>

const expenseTitleInput = z.string().trim().max(CAPS.name, `Keep it to ${CAPS.name} characters`)
const expenseNotesInput = z.string().max(EXPENSE_NOTES_CAP, `Keep it to ${EXPENSE_NOTES_CAP} characters`)

export const createExpenseInput = z.object({
  id: uuid,
  amount: positiveMoney,
  category: spendCategory,
  /** Blank or missing becomes the category label (AC-3). */
  title: expenseTitleInput.optional(),
  day,
  notes: expenseNotesInput.default(''),
  paidBy: userId,
  split: splitInput,
  foreign: foreignInput.optional(),
})
export type CreateExpenseInput = z.input<typeof createExpenseInput>

export const patchExpenseInput = z
  .object({
    amount: positiveMoney.optional(),
    category: spendCategory.optional(),
    title: expenseTitleInput.optional(),
    day: day.optional(),
    notes: expenseNotesInput.optional(),
    paidBy: userId.optional(),
    split: splitInput.optional(),
    /** null goes back to the trip's currency. */
    foreign: foreignInput.nullable().optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), 'Nothing to change')
export type PatchExpenseInput = z.input<typeof patchExpenseInput>

export const createSettlementInput = z.object({
  id: uuid,
  fromUserId: userId,
  toUserId: userId,
  amount: positiveMoney,
})
export type CreateSettlementInput = z.input<typeof createSettlementInput>

/** The owner's budget (AC-10): `null` or a missing key means not set. */
export const budgetInput = z.object({
  total: positiveMoney.nullable().default(null),
  byCategory: z.partialRecord(spendCategory, positiveMoney).default({}),
})
export type BudgetInput = z.input<typeof budgetInput>

/** A record as its reader sees it: `_id` as `id`, no `tripId`. */
export type ExpenseView = Omit<ExpenseDoc, '_id' | 'tripId'> & { id: string }
export type SettlementView = Omit<SettlementDoc, '_id' | 'tripId'> & { id: string }

export interface FormerPerson {
  userId: string
  name: string
}

/**
 * Everything money for one trip, in one answer: balances need all of it, and
 * trip views do not carry the saved names of people who left (AC-2, AC-16).
 */
export interface MoneyView {
  expenses: ExpenseView[]
  settlements: SettlementView[]
  formerMembers: FormerPerson[]
}

export const toExpenseView = (doc: ExpenseDoc): ExpenseView => {
  const { _id, tripId: _trip, ...rest } = doc
  return { id: _id, ...rest }
}
export const toSettlementView = (doc: SettlementDoc): SettlementView => {
  const { _id, tripId: _trip, ...rest } = doc
  return { id: _id, ...rest }
}
