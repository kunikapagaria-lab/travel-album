import Big from 'big.js'
import type { z } from 'zod'
import { matchesRate, type ForeignAmount } from '../../shared/foreign.js'
import { splitEqual } from '../../shared/money.js'
import { canRecordSettlement, expenseTitle } from '../../shared/spend.js'
import {
  expenseDoc,
  settlementDoc,
  type createExpenseInput,
  type ExpenseDoc,
  type MemberRole,
  type patchExpenseInput,
  type SettlementDoc,
  type splitInput,
} from '../../shared/schema/index.js'
import { ApiError } from '../errors.js'

/**
 * Pure money rules for spec 0015: no database. server/money/money.ts reads and
 * writes through tripScope and calls these; the app runs them too so a change
 * shows at once offline.
 */

export const NOT_A_MEMBER = 'That person is not on this trip'
export const NOT_YOURS = 'Only whoever logged it or the trip owner can change this'
export const SAME_PERSON = 'A payment needs two different people'
export const NOT_YOUR_PAYMENT = 'Only the person paying, the person paid or the trip owner can record this'

type Split = z.output<typeof splitInput>
type Share = { userId: string; amount: string }

/** The stored shares for a split (AC-4, AC-5). Throws a 400 when exact amounts do not add up. */
export function sharesFor(amount: string, split: Split): { splitMode: 'equal' | 'exact'; shares: Share[] } {
  if (split.mode === 'equal') return { splitMode: 'equal', shares: splitEqual(amount, split.userIds) }
  const total = split.shares.reduce((acc, s) => acc.plus(s.amount), new Big(0))
  if (!total.eq(amount)) {
    const msg = `The shares add up to ${total.toFixed(2)}, not ${amount}`
    throw new ApiError('validation_error', msg, { split: msg })
  }
  return {
    splitMode: 'exact',
    shares: split.shares.map((s) => ({ userId: s.userId, amount: new Big(s.amount).toFixed(2) })),
  }
}

export const RATE_MISMATCH = "The amount doesn't match the other currency and its rate"
export const SAME_CURRENCY = "That is the trip's currency already. Enter the amount without another currency"

/** An expense in another currency (spec 0028): its trip currency amount must be what the rate gives. */
function checkForeign(amount: string, foreign: ForeignAmount, tripCurrency: string | undefined): void {
  if (tripCurrency && foreign.currency === tripCurrency)
    throw new ApiError('validation_error', SAME_CURRENCY, { foreign: SAME_CURRENCY })
  if (!matchesRate(amount, foreign)) throw new ApiError('validation_error', RATE_MISMATCH, { amount: RATE_MISMATCH })
}

/** Every person named must be a current member, except `allowed` (people already on the expense, AC-19). */
function checkPeople(
  ids: readonly string[],
  memberIds: readonly string[],
  allowed: readonly string[],
  field: string,
): void {
  for (const id of ids) {
    if (!memberIds.includes(id) && !allowed.includes(id))
      throw new ApiError('validation_error', NOT_A_MEMBER, { [field]: NOT_A_MEMBER })
  }
}

const splitUserIds = (split: Split): string[] =>
  split.mode === 'equal' ? split.userIds : split.shares.map((s) => s.userId)

/** A new expense. `memberIds` are the current members of the trip. */
export function newExpenseDoc(
  input: z.output<typeof createExpenseInput>,
  tripId: string,
  userId: string,
  memberIds: readonly string[],
  now: string,
  tripCurrency?: string,
): ExpenseDoc {
  const split = input.split
  if (input.foreign) checkForeign(input.amount, input.foreign, tripCurrency)
  checkPeople([input.paidBy], memberIds, [], 'paidBy')
  checkPeople(splitUserIds(split), memberIds, [], 'split')
  const { splitMode, shares } = sharesFor(input.amount, split)
  return expenseDoc.parse({
    _id: input.id,
    tripId,
    title: expenseTitle(input.title, input.category),
    amount: input.amount,
    category: input.category,
    paidBy: input.paidBy,
    day: input.day,
    notes: input.notes,
    splitMode,
    shares,
    ...(input.foreign ? { foreign: input.foreign } : {}),
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  })
}

/**
 * The expense after a change (AC-7). Only what is sent changes. A new amount on
 * an equal split is shared again among the same people; on an exact split it
 * needs new exact shares.
 */
export function applyExpensePatch(
  old: ExpenseDoc,
  patch: z.output<typeof patchExpenseInput>,
  userId: string,
  memberIds: readonly string[],
  now: string,
  tripCurrency?: string,
): ExpenseDoc {
  const next: ExpenseDoc = { ...old, updatedAt: now, updatedBy: userId }
  const onExpense = [old.paidBy, ...old.shares.map((s) => s.userId)]
  if (patch.category !== undefined) next.category = patch.category
  if (patch.title !== undefined) next.title = expenseTitle(patch.title, next.category)
  if (patch.day !== undefined) next.day = patch.day
  if (patch.notes !== undefined) next.notes = patch.notes
  if (patch.paidBy !== undefined) {
    checkPeople([patch.paidBy], memberIds, onExpense, 'paidBy')
    next.paidBy = patch.paidBy
  }
  if (patch.amount !== undefined) next.amount = patch.amount
  // null goes back to the trip's currency (spec 0028).
  if (patch.foreign === null) delete next.foreign
  else if (patch.foreign !== undefined) next.foreign = patch.foreign
  if (next.foreign && (patch.amount !== undefined || patch.foreign !== undefined))
    checkForeign(next.amount, next.foreign, tripCurrency)
  if (patch.split !== undefined) {
    const split = patch.split
    checkPeople(splitUserIds(split), memberIds, onExpense, 'split')
    const { splitMode, shares } = sharesFor(next.amount, split)
    next.splitMode = splitMode
    next.shares = shares
  } else if (patch.amount !== undefined) {
    if (old.splitMode === 'exact') {
      const msg = 'Enter the exact amounts again for the new total'
      throw new ApiError('validation_error', msg, { split: msg })
    }
    next.shares = splitEqual(
      next.amount,
      old.shares.map((s) => s.userId),
    )
  }
  return expenseDoc.parse(next)
}

/** May this caller change the expense? 403 with the same message everywhere (AC-18). */
export function assertCanChange(expense: { createdBy: string }, userId: string, role: MemberRole): void {
  if (expense.createdBy !== userId && role !== 'owner') throw new ApiError('forbidden', NOT_YOURS)
}

/** A new recorded payment (AC-14, AC-19). Payer and receiver may be current or former members. */
export function newSettlementDoc(
  input: { id: string; fromUserId: string; toUserId: string; amount: string },
  tripId: string,
  userId: string,
  role: MemberRole,
  knownIds: readonly string[],
  now: string,
): SettlementDoc {
  if (input.fromUserId === input.toUserId)
    throw new ApiError('validation_error', SAME_PERSON, { toUserId: SAME_PERSON })
  for (const id of [input.fromUserId, input.toUserId]) {
    if (!knownIds.includes(id)) throw new ApiError('validation_error', NOT_A_MEMBER, { fromUserId: NOT_A_MEMBER })
  }
  if (!canRecordSettlement(input, userId, role)) throw new ApiError('forbidden', NOT_YOUR_PAYMENT)
  return settlementDoc.parse({
    _id: input.id,
    tripId,
    fromUserId: input.fromUserId,
    toUserId: input.toUserId,
    amount: input.amount,
    settledAt: now,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  })
}
