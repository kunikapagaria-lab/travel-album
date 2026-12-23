import Big from 'big.js'
import { z } from 'zod'
import { foreignAmount, matchesRate } from '../foreign.js'
import { compareMoney, money } from '../money.js'
import { authorship, CAPS, day, requiredText, text, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'
import { spendCategory } from './trip.js'

/** Notes on an expense (spec 0015). */
export const EXPENSE_NOTES_CAP = 1000
/** The most people one expense can be split between: a trip holds at most 20. */
export const MAX_SHARERS = 20

export const share = z.object({ userId, amount: money })

/**
 * One expense (spec 0015, spec 0002). Equal splits are stored as shares too,
 * so a later joiner never changes an old expense. `paidBy` and the sharers may
 * be people who have since left the trip.
 */
export const expenseDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    title: requiredText(CAPS.name),
    amount: money,
    category: spendCategory,
    paidBy: userId,
    day,
    notes: text(EXPENSE_NOTES_CAP),
    splitMode: z.enum(['equal', 'exact']),
    shares: z.array(share).min(1).max(MAX_SHARERS),
    /** Paid in another currency (spec 0028): what was paid and the rate. `amount` is then the trip currency result. */
    foreign: foreignAmount.optional(),
    ...authorship,
  })
  .superRefine((e, ctx) => {
    if (compareMoney(e.amount, '0.00') <= 0)
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'must be more than 0' })
    const total = e.shares.reduce((acc, s) => acc.plus(s.amount), new Big(0))
    if (!total.eq(e.amount)) ctx.addIssue({ code: 'custom', path: ['shares'], message: 'must add up to the amount' })
    if (e.foreign && !matchesRate(e.amount, e.foreign)) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: "must be what the other currency's amount comes to at the rate",
      })
    }
    if (new Set(e.shares.map((s) => s.userId)).size !== e.shares.length) {
      ctx.addIssue({ code: 'custom', path: ['shares'], message: 'lists a person twice' })
    }
  })
export type ExpenseDoc = z.infer<typeof expenseDoc>

/** Money is group level data and never public (spec 0002). */
export const expensePrivacy = {
  _id: 'group',
  tripId: 'group',
  title: 'group',
  amount: 'group',
  category: 'group',
  paidBy: 'group',
  day: 'group',
  notes: 'group',
  splitMode: 'group',
  shares: 'group',
  foreign: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<ExpenseDoc>
