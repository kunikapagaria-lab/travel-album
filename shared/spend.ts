import Big from 'big.js'
import { compareMoney, sumMoney } from './money.js'
import type { MemberRole, SpendCategory } from './schema/trip.js'

/**
 * Pure money rules that the server and the phone both run (spec 0015), so the
 * phone shows what the server will store. All arithmetic goes through the
 * money helpers, never ordinary numbers.
 */

export const SPEND_CATEGORIES = [
  'stay',
  'travel',
  'food',
  'activities',
  'shopping',
  'other',
] as const satisfies readonly SpendCategory[]

export const SPEND_LABELS: Record<SpendCategory, string> = {
  stay: 'Stay',
  travel: 'Travel',
  food: 'Food',
  activities: 'Activities',
  shopping: 'Shopping',
  other: 'Other',
}

/** A blank title is saved as the category label (AC-3). */
export const expenseTitle = (title: string | undefined | null, category: SpendCategory): string => {
  const t = title?.trim()
  return t ? t : SPEND_LABELS[category]
}

/** Today when it falls inside the trip, else the trip's first day (AC-3). */
export const defaultExpenseDay = (startDay: string, endDay: string, today: string): string =>
  today >= startDay && today <= endDay ? today : startDay

/** Who may change or delete an expense: the person who logged it, and the trip owner (AC-7). */
export const canChangeExpense = (expense: { createdBy: string }, userId: string, role: MemberRole): boolean =>
  expense.createdBy === userId || role === 'owner'

/** Who may record a payment: the payer, the receiver and the trip owner (AC-14). */
export const canRecordSettlement = (
  s: { fromUserId: string; toUserId: string },
  userId: string,
  role: MemberRole,
): boolean => s.fromUserId === userId || s.toUserId === userId || role === 'owner'

/** Who may delete a recorded payment: the payer, the receiver, whoever recorded it, and the owner (AC-15). */
export const canDeleteSettlement = (
  s: { fromUserId: string; toUserId: string; createdBy: string },
  userId: string,
  role: MemberRole,
): boolean => canRecordSettlement(s, userId, role) || s.createdBy === userId

/** Money spent in each category, and in all (AC-9). Categories with no spending are 0.00. */
export function spentByCategory(
  expenses: readonly { category: SpendCategory; amount: string }[],
): Record<SpendCategory, string> {
  const out = {} as Record<SpendCategory, string>
  for (const c of SPEND_CATEGORIES) out[c] = sumMoney(expenses.filter((e) => e.category === c).map((e) => e.amount))
  return out
}

export const totalSpent = (expenses: readonly { amount: string }[]): string => sumMoney(expenses.map((e) => e.amount))

/** Budget minus spent: positive is left, negative is over (AC-9). */
export function budgetLeft(budget: string, spent: string): { left: string; over: boolean } {
  const diff = new Big(budget).minus(spent)
  return { left: diff.abs().toFixed(2), over: compareMoney(diff.toFixed(2), '0.00') < 0 }
}
