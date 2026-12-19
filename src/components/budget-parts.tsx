import Big from 'big.js'
import { TriangleAlert, Trash2, Wallet } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { bookedByCategory, bookedTotal, plannedTotal } from '@/lib/booked-rules'
import { IconCircle } from '@/components/icon-circle'
import { SPEND_ICONS, type PersonName } from '@/components/money-parts'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { SectionHeader } from '@/components/section-header'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { formatMoney, saveBudget } from '@/lib/money'
import { errorText } from '@/lib/trips'
import { useQueryClient } from '@tanstack/react-query'
import { balances, suggestedPayments, type Payment } from '../../shared/balances'
import {
  budgetLeft,
  canDeleteSettlement,
  canRecordSettlement,
  SPEND_CATEGORIES,
  SPEND_LABELS,
  spentByCategory,
  totalSpent,
} from '../../shared/spend'
import { positiveMoney, type BudgetInput, type ExpenseView, type SettlementView } from '../../shared/schema/money-api'
import type { BookingType } from '../../shared/schema/booking'
import type { Budget, SpendCategory } from '../../shared/schema/trip'
import type { TripView } from '../../shared/schema/trip-api'
import { formatShortDay, istDayOf } from '../../shared/time'

/**
 * The Budget and Settle up tabs (spec 0015). They fetch nothing: the route
 * passes plain data and handlers in.
 */

/* ---------------------------------------------------------------- Budget tab */

type BarProps = {
  label: string
  icon?: React.ReactNode
  spent: string
  budget: string | undefined
  currency: string
  /** Booking prices in this category, shown for information only (never added to spent). */
  booked?: string
}

/** One line of planned against spent. Over budget says so in words and an icon, never by colour alone (AC-9). */
function BudgetLine({ label, icon, spent, budget, currency, booked }: BarProps) {
  const has = budget !== undefined
  const status = has ? budgetLeft(budget, spent) : null
  const pct = has && new Big(budget).gt(0) ? Math.min(100, new Big(spent).div(budget).times(100).toNumber()) : 0
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        {icon}
        <span className="min-w-0 flex-1 truncate text-body font-medium">{label}</span>
        <span className="text-body tabular-nums">{formatMoney(spent, currency)}</span>
      </div>
      {has && status ? (
        <>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={status.over ? 'h-full bg-destructive' : 'h-full bg-primary'} style={{ width: `${pct}%` }} />
          </div>
          <p className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
            {status.over && <TriangleAlert className="size-4 text-destructive" aria-hidden />}
            <span>
              Budget {formatMoney(budget, currency)} ·{' '}
              {status.over
                ? `Over by ${formatMoney(status.left, currency)}`
                : `${formatMoney(status.left, currency)} left`}
            </span>
          </p>
        </>
      ) : (
        <p className="text-body-sm text-muted-foreground">No budget set</p>
      )}
      {booked && <p className="text-body-sm text-muted-foreground">Booked {formatMoney(booked, currency)}</p>}
    </li>
  )
}

type BudgetTabProps = {
  trip: TripView
  expenses: readonly ExpenseView[]
  /** For the "booked and planned" lines: shown, never counted into spent (spec 0015, AC-11 as amended). */
  bookings: readonly { type: BookingType; price: string | null }[]
  items: readonly { estimatedCost: string | null }[]
  isOwner: boolean
  online: boolean
  onSet: () => void
}

/** Planned against spent, for the trip and for each category (AC-9, AC-11). Planned is only what the owner typed. */
export function BudgetTab({ trip, expenses, bookings, items, isOwner, online, onSet }: BudgetTabProps) {
  const spent = spentByCategory(expenses)
  const total = totalSpent(expenses)
  const booked = bookedByCategory(bookings)
  const bookedAll = bookedTotal(bookings)
  const planned = plannedTotal(items)
  const budget = trip.budget
  const none = !budget || (budget.total === undefined && Object.keys(budget.byCategory).length === 0)
  return (
    <>
      {none && isOwner && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-card">
          <p className="text-body">No budget yet. Set one so the group can see how it is going.</p>
        </div>
      )}
      <section aria-labelledby="budget-whole" className="flex flex-col gap-1">
        <SectionHeader
          id="budget-whole"
          title="Whole trip"
          action={
            isOwner ? (
              <Button variant="ghost" size="md" onClick={onSet} disabled={!online}>
                Set budget
              </Button>
            ) : undefined
          }
        />
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
          <BudgetLine label="Total" spent={total} budget={budget?.total} currency={trip.currency} />
        </ul>
        {(bookedAll || planned) && (
          <p className="px-1 text-body-sm text-muted-foreground">
            {[
              bookedAll && `Booked ${formatMoney(bookedAll, trip.currency)}`,
              planned && `Planned in the itinerary ${formatMoney(planned, trip.currency)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            . Spent counts only logged expenses, so nothing is counted twice.
          </p>
        )}
        {isOwner && !online && (
          <p className="px-1 text-body-sm text-muted-foreground">Setting the budget needs a connection.</p>
        )}
      </section>
      <section aria-labelledby="budget-cats" className="flex flex-col gap-1">
        <SectionHeader id="budget-cats" title="By category" />
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
          {SPEND_CATEGORIES.map((c) => (
            <BudgetLine
              key={c}
              label={SPEND_LABELS[c]}
              icon={<IconCircle icon={SPEND_ICONS[c]} />}
              spent={spent[c]}
              budget={budget?.byCategory[c]}
              currency={trip.currency}
              booked={booked[c]}
            />
          ))}
        </ul>
      </section>
    </>
  )
}

type BudgetSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tripId: string
  currency: string
  budget: Budget | null
}

/** The owner's budget: an optional total and an optional amount per category; empty means not set (AC-10). */
export function BudgetSheet({ open, onOpenChange, tripId, currency, budget }: BudgetSheetProps) {
  const formId = React.useId()
  const qc = useQueryClient()
  const start = React.useCallback(
    () => ({
      total: budget?.total ?? '',
      cats: Object.fromEntries(SPEND_CATEGORIES.map((c) => [c, budget?.byCategory[c] ?? ''])) as Record<
        SpendCategory,
        string
      >,
    }),
    [budget],
  )
  const [vals, setVals] = React.useState(start)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setVals(start())
      setErrors({})
      setError(null)
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const parse = (key: string, raw: string): string | null => {
      if (!raw.trim()) return null
      const r = positiveMoney.safeParse(raw)
      if (!r.success) {
        errs[key] = 'Enter an amount more than 0, with at most 2 decimals'
        return null
      }
      return r.data
    }
    const total = parse('total', vals.total)
    const byCategory: NonNullable<BudgetInput['byCategory']> = {}
    for (const c of SPEND_CATEGORIES) {
      const v = parse(c, vals.cats[c])
      if (v) byCategory[c] = v
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    setSaving(true)
    setError(null)
    try {
      await saveBudget(qc, tripId, { total, byCategory })
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Set budget"
      description="Leave a box empty to leave it unset. The total and the categories do not have to add up."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label={`Whole trip (${currency})`} error={errors.total}>
          <Input
            name="total"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Not set"
            value={vals.total}
            onChange={(e) => setVals((v) => ({ ...v, total: e.target.value }))}
          />
        </Field>
        {SPEND_CATEGORIES.map((c) => (
          <Field key={c} label={SPEND_LABELS[c]} error={errors[c]}>
            <Input
              name={c}
              inputMode="decimal"
              autoComplete="off"
              placeholder="Not set"
              value={vals.cats[c]}
              onChange={(e) => setVals((v) => ({ ...v, cats: { ...v.cats, [c]: e.target.value } }))}
            />
          </Field>
        ))}
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

/* ---------------------------------------------------------------- Settle up tab */

type SettleTabProps = {
  trip: TripView
  expenses: readonly ExpenseView[]
  settlements: readonly SettlementView[]
  nameOf: PersonName
  meId: string
  onMarkPaid: (p: Payment) => void
  onDelete: (s: SettlementView) => void
}

/**
 * Who owes whom (AC-12 to AC-16). Everything here is worked out from the
 * expenses and payments on this phone, so it works with no signal.
 */
export function SettleTab({ trip, expenses, settlements, nameOf, meId, onMarkPaid, onDelete }: SettleTabProps) {
  const nets = React.useMemo(() => balances(expenses, settlements), [expenses, settlements])
  const payments = React.useMemo(() => suggestedPayments(nets), [nets])
  const mine = new Big(nets.get(meId) ?? '0')
  const you = (id: string) => (id === meId ? 'You' : nameOf(id))
  const money = (a: string) => formatMoney(a, trip.currency)
  const recent = React.useMemo(
    () => [...settlements].sort((a, b) => (a.settledAt < b.settledAt ? 1 : -1)),
    [settlements],
  )

  return (
    <>
      <div className="rounded-xl bg-card px-4 py-4 shadow-card" aria-live="polite">
        <p className="text-body font-semibold">
          {mine.gt(0)
            ? `You are owed ${money(mine.toFixed(2))}`
            : mine.lt(0)
              ? `You owe ${money(mine.abs().toFixed(2))}`
              : 'You are all settled up'}
        </p>
      </div>

      <section aria-labelledby="settle-suggested" className="flex flex-col gap-1">
        <SectionHeader id="settle-suggested" title="Suggested payments" />
        {payments.length === 0 ? (
          <p className="rounded-xl bg-card px-4 py-8 text-center text-body text-muted-foreground shadow-card">
            Everyone is settled up
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
            {payments.map((p) => (
              <li key={`${p.from}-${p.to}`} className="flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5">
                <span className="min-w-0 flex-1 text-body">
                  <span className="font-medium">{you(p.from)}</span> {p.from === meId ? 'pay' : 'pays'}{' '}
                  <span className="font-medium">{you(p.to)}</span>
                </span>
                <span className="shrink-0 text-body font-semibold tabular-nums">{money(p.amount)}</span>
                {canRecordSettlement({ fromUserId: p.from, toUserId: p.to }, meId, trip.myRole) && (
                  <Button size="md" variant="secondary" onClick={() => onMarkPaid(p)}>
                    Mark paid
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="settle-recorded" className="flex flex-col gap-1">
        <SectionHeader id="settle-recorded" title="Payments recorded" />
        {recent.length === 0 ? (
          <p className="rounded-xl bg-card px-4 py-6 text-center text-body-sm text-muted-foreground shadow-card">
            No payments recorded yet
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
            {recent.map((s) => (
              <li key={s.id} className="flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5">
                <IconCircle icon={Wallet} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body">
                    {you(s.fromUserId)} paid {you(s.toUserId)}
                  </span>
                  <span className="text-body-sm text-muted-foreground">{formatShortDay(istDayOf(s.settledAt))}</span>
                </span>
                <span className="shrink-0 text-body font-semibold tabular-nums">{money(s.amount)}</span>
                {canDeleteSettlement(s, meId, trip.myRole) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete payment from ${you(s.fromUserId)} to ${you(s.toUserId)}`}
                    onClick={() => onDelete(s)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

type MarkPaidProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  payment: Payment | null
  currency: string
  nameOf: PersonName
  meId: string
  onSave: (p: Payment) => Promise<void>
}

/** "Mark paid": prefilled with the suggested amount, which can be changed (AC-14). */
export function MarkPaidSheet({ open, onOpenChange, payment, currency, nameOf, meId, onSave }: MarkPaidProps) {
  const formId = React.useId()
  const [amount, setAmount] = React.useState(payment?.amount ?? '')
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setAmount(payment?.amount ?? '')
      setError(null)
      setSaving(false)
    }
  }

  const who = (id: string) => (id === meId ? 'you' : nameOf(id))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payment) return
    const ok = positiveMoney.safeParse(amount)
    if (!ok.success) return setError('Enter an amount more than 0, with at most 2 decimals')
    setSaving(true)
    setError(null)
    try {
      await onSave({ ...payment, amount: ok.data })
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Record a payment"
      description={
        payment
          ? `${who(payment.from)} paid ${who(payment.to)}. Trip Album only keeps the record; it does not move money.`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Mark paid
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label={`Amount (${currency})`}>
          <Input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
