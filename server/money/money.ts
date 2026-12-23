import { MongoServerError } from 'mongodb'
import type { z } from 'zod'
import { LIMITS } from '../../shared/limits.js'
import {
  toExpenseView,
  toSettlementView,
  type budgetInput,
  type Budget,
  type createExpenseInput,
  type createSettlementInput,
  type ExpenseDoc,
  type ExpenseView,
  type MoneyView,
  type patchExpenseInput,
  type SettlementView,
} from '../../shared/schema/index.js'
import { canDeleteSettlement } from '../../shared/spend.js'
import { expenses, settlements, trips } from '../collections.js'
import { applyExpensePatch, assertCanChange, newExpenseDoc, newSettlementDoc } from '../domain/money.js'
import { ApiError } from '../errors.js'
import { requireTripMember, tripScope } from '../membership.js'
import { bumpRev, REV_BUMP } from '../trips/rev.js'

/**
 * Budget, expenses and settlements (spec 0015). Every function checks
 * membership first and reaches records only through tripScope. Rights beyond
 * membership (who logged it, the owner) are checked here from the session and
 * the trip, never from the request.
 */

const nowIso = () => new Date().toISOString()
const expenseGone = () => new ApiError('not_found', 'Someone deleted this expense')
const paymentGone = () => new ApiError('not_found', 'Someone deleted this payment')
const taken = () => new ApiError('conflict', 'That ID is already taken')

const roleOf = (trip: { members: { userId: string; role: 'owner' | 'editor' }[] }, userId: string) =>
  trip.members.find((m) => m.userId === userId)!.role

/** Everything money for the trip, in one answer (AC-2, AC-16). At most 1000 and 500 small records, so no paging. */
export async function listMoney(tripId: string, userId: string): Promise<MoneyView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const [ex, st] = await Promise.all([scope.find('expenses').toArray(), scope.find('settlements').toArray()])
  return {
    expenses: ex.map(toExpenseView),
    settlements: st.map(toSettlementView),
    formerMembers: trip.formerMembers.map((f) => ({ userId: f.userId, name: f.name })),
  }
}

/** Creates an expense, safe to repeat: the same id again returns it unchanged (also how Undo works). */
export async function createExpense(
  tripId: string,
  userId: string,
  input: z.output<typeof createExpenseInput>,
): Promise<{ item: ExpenseView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const existing = await expenses.findOne({ _id: input.id })
  if (existing) {
    if (existing.tripId !== trip._id) throw taken()
    return { item: toExpenseView(existing), created: false }
  }
  if ((await scope.countDocuments('expenses')) >= LIMITS.expenses) {
    throw new ApiError('conflict', `This trip already has ${LIMITS.expenses} expenses`)
  }
  const doc = newExpenseDoc(
    input,
    trip._id,
    userId,
    trip.members.map((m) => m.userId),
    nowIso(),
    trip.currency,
  )
  try {
    await scope.insertOne('expenses', doc)
    await bumpRev(trip._id)
    return { item: toExpenseView(doc), created: true }
  } catch (e) {
    // Two copies of the same request raced past the read above.
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await expenses.findOne({ _id: input.id })
      if (again && again.tripId === trip._id) return { item: toExpenseView(again), created: false }
    }
    throw e
  }
}

/** Changes only the fields sent (AC-24). Only whoever logged it, or the owner (AC-7, AC-18). */
export async function patchExpense(
  tripId: string,
  expenseId: string,
  userId: string,
  patch: z.output<typeof patchExpenseInput>,
): Promise<ExpenseView> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('expenses', { _id: expenseId })
  if (!old) throw expenseGone()
  assertCanChange(old, userId, roleOf(trip, userId))
  const doc = applyExpensePatch(
    old,
    patch,
    userId,
    trip.members.map((m) => m.userId),
    nowIso(),
    trip.currency,
  )

  const set: Partial<ExpenseDoc> = { updatedAt: doc.updatedAt, updatedBy: userId }
  if (patch.amount !== undefined) set.amount = doc.amount
  if (patch.category !== undefined) set.category = doc.category
  if (patch.title !== undefined) set.title = doc.title
  if (patch.day !== undefined) set.day = doc.day
  if (patch.notes !== undefined) set.notes = doc.notes
  if (patch.paidBy !== undefined) set.paidBy = doc.paidBy
  // Another currency is set, changed or (null) cleared (spec 0028).
  if (doc.foreign) set.foreign = doc.foreign
  if (patch.split !== undefined || patch.amount !== undefined) {
    set.splitMode = doc.splitMode
    set.shares = doc.shares
  }
  const res = await scope.updateOne(
    'expenses',
    { _id: expenseId },
    { $set: set, ...(patch.foreign === null ? { $unset: { foreign: '' as const } } : {}) },
  )
  if (res.matchedCount === 0) throw expenseGone()
  await bumpRev(trip._id)
  return toExpenseView(doc)
}

export async function deleteExpense(tripId: string, expenseId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('expenses', { _id: expenseId })
  if (!old) throw expenseGone()
  assertCanChange(old, userId, roleOf(trip, userId))
  const res = await scope.deleteOne('expenses', { _id: expenseId })
  if (res.deletedCount === 0) throw expenseGone()
  await bumpRev(trip._id)
}

/** Records a payment, safe to repeat by id (AC-14, AC-19). */
export async function createSettlement(
  tripId: string,
  userId: string,
  input: z.output<typeof createSettlementInput>,
): Promise<{ item: SettlementView; created: boolean }> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const existing = await settlements.findOne({ _id: input.id })
  if (existing) {
    if (existing.tripId !== trip._id) throw taken()
    return { item: toSettlementView(existing), created: false }
  }
  if ((await scope.countDocuments('settlements')) >= LIMITS.settlements) {
    throw new ApiError('conflict', `This trip already has ${LIMITS.settlements} payments recorded`)
  }
  const known = [...trip.members.map((m) => m.userId), ...trip.formerMembers.map((f) => f.userId)]
  const doc = newSettlementDoc(input, trip._id, userId, roleOf(trip, userId), known, nowIso())
  try {
    await scope.insertOne('settlements', doc)
    await bumpRev(trip._id)
    return { item: toSettlementView(doc), created: true }
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) {
      const again = await settlements.findOne({ _id: input.id })
      if (again && again.tripId === trip._id) return { item: toSettlementView(again), created: false }
    }
    throw e
  }
}

export async function deleteSettlement(tripId: string, settlementId: string, userId: string): Promise<void> {
  const trip = await requireTripMember(userId, tripId)
  const scope = tripScope(userId, trip)
  const old = await scope.findOne('settlements', { _id: settlementId })
  if (!old) throw paymentGone()
  if (!canDeleteSettlement(old, userId, roleOf(trip, userId))) {
    throw new ApiError(
      'forbidden',
      'Only the people in this payment, whoever recorded it or the trip owner can delete it',
    )
  }
  const res = await scope.deleteOne('settlements', { _id: settlementId })
  if (res.deletedCount === 0) throw paymentGone()
  await bumpRev(trip._id)
}

/** Sets the whole budget. Owner only; a missing amount means not set (AC-10). */
export async function setBudget(
  tripId: string,
  userId: string,
  input: z.output<typeof budgetInput>,
): Promise<{ budget: Budget | null }> {
  const trip = await requireTripMember(userId, tripId)
  if (roleOf(trip, userId) !== 'owner') throw new ApiError('forbidden', 'Only the trip owner can set the budget')
  const byCategory = Object.fromEntries(
    Object.entries(input.byCategory).filter(([, v]) => v !== undefined),
  ) as Budget['byCategory']
  const empty = input.total === null && Object.keys(byCategory).length === 0
  const budget: Budget | null = empty ? null : { ...(input.total === null ? {} : { total: input.total }), byCategory }
  await trips.updateOne(
    { _id: trip._id },
    {
      ...(budget
        ? { $set: { budget, updatedAt: nowIso(), updatedBy: userId } }
        : { $unset: { budget: '' }, $set: { updatedAt: nowIso(), updatedBy: userId } }),
      ...REV_BUMP,
    },
  )
  return { budget }
}
