import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { BudgetSheet, BudgetTab, MarkPaidSheet, SettleTab } from '@/components/budget-parts'
import { ErrorState } from '@/components/empty-state'
import { ExpenseList, ExpenseSheet, type PersonName } from '@/components/money-parts'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { bookingsQuery } from '@/lib/bookings'
import { useOnline } from '@/lib/hooks'
import { itemsQuery } from '@/lib/items'
import {
  expenseUndoInput,
  formatMoney,
  isMoneyGone,
  moneyQuery,
  settlementUndoInput,
  useCreateExpense,
  useCreateSettlement,
  useDeleteExpense,
  useDeleteSettlement,
  useUpdateExpense,
} from '@/lib/money'
import { errorText, isLostAccess } from '@/lib/trips'
import { cn } from '@/lib/utils'
import type { Payment } from '../../../../../shared/balances'
import type { ExpenseView, SettlementView } from '../../../../../shared/schema/money-api'
import { totalSpent } from '../../../../../shared/spend'
import { useTripView } from '../-trip-parts'

export const Route = createFileRoute('/_app/trips/$tripId/money')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(moneyQuery(params.tripId))
  },
  component: MoneyPage,
})

const UNDO_MS = 6000
const TABS = [
  { id: 'expenses', label: 'Expenses' },
  { id: 'budget', label: 'Budget' },
  { id: 'settle', label: 'Settle up' },
] as const
type TabId = (typeof TABS)[number]['id']

/**
 * Money (spec 0015, renamed in spec 0018): Expenses, Budget and Settle up, one at a time. Balances
 * are worked out from the expenses and payments saved on this phone, so
 * everything but "Set budget" works offline (AC-22).
 */
function MoneyPage() {
  const { tripId } = Route.useParams()
  const { user } = Route.useRouteContext()
  const trip = useTripView(tripId)
  // Shown on the Budget tab beside spent, never added in (spec 0015, AC-11 as amended).
  const bookings = useQuery(bookingsQuery(tripId))
  const items = useQuery(itemsQuery(tripId))
  const queryClient = useQueryClient()
  const online = useOnline()
  const money = useQuery(moneyQuery(tripId))
  const createExpense = useCreateExpense(tripId)
  const updateExpense = useUpdateExpense(tripId)
  const deleteExpense = useDeleteExpense(tripId)
  const createSettlement = useCreateSettlement(tripId)
  const deleteSettlement = useDeleteSettlement(tripId)

  const [tab, setTab] = React.useState<TabId>('expenses')
  const [editing, setEditing] = React.useState<ExpenseView | null>(null)
  const [expenseOpen, setExpenseOpen] = React.useState(false)
  const [budgetOpen, setBudgetOpen] = React.useState(false)
  const [paying, setPaying] = React.useState<Payment | null>(null)
  const [payOpen, setPayOpen] = React.useState(false)

  // Losing access while here shows the trip's lost access screen.
  React.useEffect(() => {
    if (isLostAccess(money.error)) void queryClient.invalidateQueries({ queryKey: ['trip', tripId] })
  }, [money.error, queryClient, tripId])

  const expenses = React.useMemo(() => money.data?.expenses ?? [], [money.data])
  const settlements = React.useMemo(() => money.data?.settlements ?? [], [money.data])
  const formerNames = React.useMemo(
    () => new Map((money.data?.formerMembers ?? []).map((f) => [f.userId, f.name])),
    [money.data],
  )

  const nameOf = React.useCallback<PersonName>(
    (id) => trip.members.find((m) => m.userId === id)?.name ?? formerNames.get(id) ?? 'Someone who left',
    [trip.members, formerNames],
  )

  const openExpense = (e: ExpenseView | null) => {
    setEditing(e)
    setExpenseOpen(true)
  }

  const removeExpense = (e: ExpenseView) => {
    setExpenseOpen(false)
    deleteExpense.mutate(e.id, {
      onSuccess: () =>
        toast('Expense deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => createExpense.mutate(expenseUndoInput(e), { onError: (err) => toast(errorText(err)) }),
          },
        }),
      onError: (err) => toast(isMoneyGone(err) ? 'Someone already deleted it' : errorText(err)),
    })
  }

  const removeSettlement = (s: SettlementView) => {
    deleteSettlement.mutate(s.id, {
      onSuccess: () =>
        toast('Payment deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => createSettlement.mutate(settlementUndoInput(s), { onError: (err) => toast(errorText(err)) }),
          },
        }),
      onError: (err) => toast(errorText(err)),
    })
  }

  const header = (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-display-sm">Money</h2>
        <span className="text-body-sm text-muted-foreground">{trip.currency}</span>
      </div>
    </>
  )

  if (money.isPending) {
    return (
      <>
        {header}
        <div role="status" aria-label="Loading money" className="flex flex-col gap-4">
          <Skeleton className="h-11 w-72 rounded-full" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      </>
    )
  }
  if (!money.data) {
    if (isLostAccess(money.error)) return null
    return (
      <>
        {header}
        <ErrorState message={errorText(money.error)} onRetry={() => void money.refetch()} retrying={money.isFetching} />
      </>
    )
  }

  const isOwner = trip.myRole === 'owner'

  return (
    <>
      {header}

      <div role="tablist" aria-label="Money sections" className="flex max-w-full gap-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`budget-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="budget-panel"
            onClick={() => setTab(t.id)}
            className={cn(
              'min-h-11 border-b-2 text-body font-medium focus-visible:outline-2 focus-visible:outline-ring',
              tab === t.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id="budget-panel"
        role="tabpanel"
        aria-labelledby={`budget-tab-${tab}`}
        className="lines flex flex-col gap-4"
      >
        {tab === 'expenses' && (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="px-1 text-body font-medium" aria-live="polite">
                Total spent {formatMoney(totalSpent(expenses), trip.currency)}
              </p>
              <Button variant="ghost" onClick={() => openExpense(null)}>
                <Plus aria-hidden />
                Log expense
              </Button>
            </div>
            {expenses.length === 0 ? (
              <p className="py-4 text-body-sm text-muted-foreground">No expenses yet.</p>
            ) : (
              <ExpenseList
                expenses={expenses}
                currency={trip.currency}
                nameOf={nameOf}
                meId={user.id}
                onOpen={openExpense}
              />
            )}
          </>
        )}
        {tab === 'budget' && (
          <BudgetTab
            trip={trip}
            expenses={expenses}
            bookings={bookings.data ?? []}
            items={items.data ?? []}
            isOwner={isOwner}
            online={online}
            onSet={() => setBudgetOpen(true)}
          />
        )}
        {tab === 'settle' && (
          <SettleTab
            trip={trip}
            expenses={expenses}
            settlements={settlements}
            nameOf={nameOf}
            meId={user.id}
            onMarkPaid={(p) => {
              setPaying(p)
              setPayOpen(true)
            }}
            onDelete={removeSettlement}
          />
        )}
      </div>

      <ExpenseSheet
        open={expenseOpen}
        onOpenChange={setExpenseOpen}
        expense={editing ? (expenses.find((x) => x.id === editing.id) ?? editing) : null}
        trip={trip}
        expenses={expenses}
        userId={user.id}
        nameOf={nameOf}
        onCreate={async (input) => {
          await createExpense.mutateAsync(input)
        }}
        onUpdate={async (expenseId, patch) => {
          await updateExpense.mutateAsync({ expenseId, patch })
        }}
        onDelete={removeExpense}
      />

      <BudgetSheet
        open={budgetOpen}
        onOpenChange={setBudgetOpen}
        tripId={tripId}
        currency={trip.currency}
        budget={trip.budget}
      />

      <MarkPaidSheet
        open={payOpen}
        onOpenChange={setPayOpen}
        payment={paying}
        currency={trip.currency}
        nameOf={nameOf}
        meId={user.id}
        onSave={async (p) => {
          await createSettlement.mutateAsync({ id: uuidv7(), fromUserId: p.from, toUserId: p.to, amount: p.amount })
        }}
      />
    </>
  )
}
