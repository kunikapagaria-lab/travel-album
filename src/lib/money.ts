import { queryOptions, type QueryClient } from '@tanstack/react-query'
import type {
  BudgetInput,
  CreateExpenseInput,
  CreateSettlementInput,
  ExpenseView,
  MoneyView,
  PatchExpenseInput,
  SettlementView,
} from '../../shared/schema/money-api'
import type { Budget } from '../../shared/schema/trip'
import type { TripView } from '../../shared/schema/trip-api'
import { api, ApiRequestError } from '@/lib/api'
import { defineOffline, useOfflineChange } from '@/lib/offline-queue'
import {
  applyCreateExpense,
  applyCreateSettlement,
  applyDeleteExpense,
  applyDeleteSettlement,
  applyUpdateExpense,
} from '@/lib/optimistic'
import { noRetryOnLostAccess } from '@/lib/trips'

/**
 * Budget, expenses and payments in the app (spec 0015). Query key
 * ['money', tripId] holds expenses, payments and the saved names of people who
 * left in one answer, because balances need all of it. The budget lives on the
 * trip view (['trip', tripId]) and is saved online only (AC-10).
 */

const key = (tripId: string) => ['money', tripId] as const

export const moneyQuery = (tripId: string) =>
  queryOptions({
    queryKey: key(tripId),
    queryFn: async (): Promise<MoneyView> =>
      (await api.trips[':id'].money.$get({ param: { id: tripId } })).json() as Promise<MoneyView>,
    retry: noRetryOnLostAccess,
  })

/** 404 on a record means a companion deleted it (AC-22). */
export const isMoneyGone = (e: unknown) => e instanceof ApiRequestError && e.status === 404

function upsert<K extends 'expenses' | 'settlements'>(
  qc: QueryClient,
  tripId: string,
  field: K,
  row: MoneyView[K][number],
) {
  qc.setQueryData<MoneyView>(key(tripId), (old) => {
    const base = old ?? { expenses: [], settlements: [], formerMembers: [] }
    const rows = (base[field] as { id: string }[]).filter((x) => x.id !== (row as { id: string }).id)
    return { ...base, [field]: [...rows, row] }
  })
}

const expenseTitleOf = (qc: QueryClient, tripId: string, id: string) =>
  qc.getQueryData<MoneyView>(key(tripId))?.expenses.find((x) => x.id === id)?.title

const named = (text: string | undefined, what: string) => (text ? `${what} '${text}'` : `${what} an expense`)

/* Money changes go through the offline queue (spec 0011), so every one works with no signal (AC-22). */

const CREATE_EXPENSE = ['money', 'createExpense'] as const
defineOffline<CreateExpenseInput, ExpenseView>({
  key: CREATE_EXPENSE,
  run: async ({ tripId, ...input }) =>
    (await api.trips[':id'].expenses.$post({ param: { id: tripId }, json: input })).json() as Promise<ExpenseView>,
  apply: (qc, { tripId, ...input }) => applyCreateExpense(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, 'expenses', item),
  describe: (_qc, v) => `Log expense '${v.title?.trim() || 'new expense'}'`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface UpdateExpenseVars {
  expenseId: string
  patch: PatchExpenseInput
}
const UPDATE_EXPENSE = ['money', 'updateExpense'] as const
defineOffline<UpdateExpenseVars, ExpenseView>({
  key: UPDATE_EXPENSE,
  run: async ({ tripId, expenseId, patch }) =>
    (
      await api.trips[':id'].expenses[':expenseId'].$patch({ param: { id: tripId, expenseId }, json: patch })
    ).json() as Promise<ExpenseView>,
  apply: (qc, { tripId, expenseId, patch }) => applyUpdateExpense(qc, tripId, expenseId, patch),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, 'expenses', item),
  describe: (qc, v) => named(expenseTitleOf(qc, v.tripId, v.expenseId), 'Edit'),
  recordId: (v) => v.expenseId,
  on404: 'drop',
})

interface DeleteExpenseVars {
  expenseId: string
}
const DELETE_EXPENSE = ['money', 'deleteExpense'] as const
defineOffline<DeleteExpenseVars, void>({
  key: DELETE_EXPENSE,
  run: async ({ tripId, expenseId }) => {
    try {
      await api.trips[':id'].expenses[':expenseId'].$delete({ param: { id: tripId, expenseId } })
    } catch (e) {
      if (!isMoneyGone(e)) throw e
    }
  },
  apply: (qc, { tripId, expenseId }) => applyDeleteExpense(qc, tripId, expenseId),
  touches: ({ tripId }) => [key(tripId)],
  describe: (qc, v) => named(expenseTitleOf(qc, v.tripId, v.expenseId), 'Delete'),
  recordId: (v) => v.expenseId,
  on404: 'done',
})

const CREATE_SETTLEMENT = ['money', 'createSettlement'] as const
defineOffline<CreateSettlementInput, SettlementView>({
  key: CREATE_SETTLEMENT,
  run: async ({ tripId, ...input }) =>
    (
      await api.trips[':id'].settlements.$post({ param: { id: tripId }, json: input })
    ).json() as Promise<SettlementView>,
  apply: (qc, { tripId, ...input }) => applyCreateSettlement(qc, tripId, input),
  touches: ({ tripId }) => [key(tripId)],
  saved: (qc, item, { tripId }) => upsert(qc, tripId, 'settlements', item),
  describe: (_qc, v) => `Record payment of ${v.amount}`,
  recordId: (v) => v.id,
  on404: 'drop',
})

interface DeleteSettlementVars {
  settlementId: string
}
const DELETE_SETTLEMENT = ['money', 'deleteSettlement'] as const
defineOffline<DeleteSettlementVars, void>({
  key: DELETE_SETTLEMENT,
  run: async ({ tripId, settlementId }) => {
    try {
      await api.trips[':id'].settlements[':settlementId'].$delete({ param: { id: tripId, settlementId } })
    } catch (e) {
      if (!isMoneyGone(e)) throw e
    }
  },
  apply: (qc, { tripId, settlementId }) => applyDeleteSettlement(qc, tripId, settlementId),
  touches: ({ tripId }) => [key(tripId)],
  describe: () => 'Delete a recorded payment',
  recordId: (v) => v.settlementId,
  on404: 'done',
})

export const useCreateExpense = (tripId: string) =>
  useOfflineChange<CreateExpenseInput, ExpenseView>(CREATE_EXPENSE, tripId)
export const useUpdateExpense = (tripId: string) =>
  useOfflineChange<UpdateExpenseVars, ExpenseView>(UPDATE_EXPENSE, tripId)
export const useCreateSettlement = (tripId: string) =>
  useOfflineChange<CreateSettlementInput, SettlementView>(CREATE_SETTLEMENT, tripId)

/** Removes it from the list at once (AC-8). */
export function useDeleteExpense(tripId: string) {
  const change = useOfflineChange<DeleteExpenseVars, void>(DELETE_EXPENSE, tripId)
  return {
    isPending: change.isPending,
    mutate: (expenseId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ expenseId }, opts),
  }
}

/** Removes a recorded payment at once (AC-15). */
export function useDeleteSettlement(tripId: string) {
  const change = useOfflineChange<DeleteSettlementVars, void>(DELETE_SETTLEMENT, tripId)
  return {
    isPending: change.isPending,
    mutate: (settlementId: string, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) =>
      change.mutate({ settlementId }, opts),
  }
}

/** Undo after deleting an expense: create it again with the same id and fields (AC-8). */
export function expenseUndoInput(e: ExpenseView): CreateExpenseInput {
  return {
    id: e.id,
    amount: e.amount,
    category: e.category,
    title: e.title,
    day: e.day,
    notes: e.notes,
    paidBy: e.paidBy,
    // An equal split goes back as equal, so it keeps its mode; the same people in the same order give the same shares.
    split:
      e.splitMode === 'equal'
        ? { mode: 'equal', userIds: e.shares.map((s) => s.userId) }
        : { mode: 'exact', shares: e.shares },
  }
}

/** Undo after deleting a payment (AC-15). */
export const settlementUndoInput = (s: SettlementView): CreateSettlementInput => ({
  id: s.id,
  fromUserId: s.fromUserId,
  toUserId: s.toUserId,
  amount: s.amount,
})

/**
 * Saves the whole budget. Owner only, and it needs a connection (AC-10); the
 * trip view on this phone is updated with the server's answer.
 */
export async function saveBudget(qc: QueryClient, tripId: string, input: BudgetInput): Promise<Budget | null> {
  const res = (await (await api.trips[':id'].budget.$put({ param: { id: tripId }, json: input })).json()) as {
    budget: Budget | null
  }
  qc.setQueryData<TripView>(['trip', tripId], (old) => (old ? { ...old, budget: res.budget } : old))
  return res.budget
}

/** Shows an amount in the trip's currency, in the phone's own style (display only; the stored value stays a canonical string). */
export function formatMoney(amount: string, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(amount))
  } catch {
    return `${currency} ${amount}`
  }
}
