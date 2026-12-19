import Big from 'big.js'
import { BedDouble, CircleEllipsis, Plane, ShoppingBag, Ticket, Trash2, Utensils, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { IconCircle } from '@/components/icon-circle'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { SectionHeader } from '@/components/section-header'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DateField } from '@/components/date-field'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatMoney } from '@/lib/money'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { splitEqual } from '../../shared/money'
import { CAPS } from '../../shared/primitives'
import { canChangeExpense, defaultExpenseDay, expenseTitle, SPEND_CATEGORIES, SPEND_LABELS } from '../../shared/spend'
import { EXPENSE_NOTES_CAP } from '../../shared/schema/expense'
import {
  positiveMoney,
  type CreateExpenseInput,
  type ExpenseView,
  type PatchExpenseInput,
} from '../../shared/schema/money-api'
import type { SpendCategory } from '../../shared/schema/trip'
import type { TripView } from '../../shared/schema/trip-api'
import { formatDayLabel, todayIst } from '../../shared/time'

/**
 * The pieces of the Expenses tab (spec 0015). They fetch nothing: the route
 * passes plain data and handlers in.
 */

/** The name of anyone on the trip now or who left (AC-2). */
export type PersonName = (userId: string) => string

export const SPEND_ICONS: Record<SpendCategory, LucideIcon> = {
  stay: BedDouble,
  travel: Plane,
  food: Utensils,
  activities: Ticket,
  shopping: ShoppingBag,
  other: CircleEllipsis,
}

/** "split 3 ways" or "split by amount" (AC-2). */
export const splitLabel = (e: ExpenseView) =>
  e.splitMode === 'exact' ? 'split by amount' : `split ${e.shares.length} ${e.shares.length === 1 ? 'way' : 'ways'}`

type ListProps = {
  expenses: readonly ExpenseView[]
  currency: string
  nameOf: PersonName
  meId: string
  onOpen: (e: ExpenseView) => void
}

/** Expenses grouped by day, newest day first, newest first inside a day (AC-2). */
export function ExpenseList({ expenses, currency, nameOf, meId, onOpen }: ListProps) {
  const days = React.useMemo(() => {
    const byDay = new Map<string, ExpenseView[]>()
    for (const e of expenses) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e])
    return [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([day, rows]) => ({ day, rows: rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) }))
  }, [expenses])

  return (
    <>
      {days.map(({ day, rows }) => {
        const id = `expense-day-${day}`
        return (
          <section key={day} aria-labelledby={id} className="flex flex-col gap-1">
            <SectionHeader id={id} title={formatDayLabel(day)} />
            <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
              {rows.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(e)}
                    className="press flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-offset-[-2px] hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring sm:px-5"
                  >
                    <IconCircle icon={SPEND_ICONS[e.category]} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body font-medium break-words">{e.title}</span>
                      <span className="text-body-sm break-words text-muted-foreground">
                        {SPEND_LABELS[e.category]} · Paid by {e.paidBy === meId ? 'you' : nameOf(e.paidBy)} ·{' '}
                        {splitLabel(e)}
                      </span>
                    </span>
                    <span className="shrink-0 text-body font-semibold tabular-nums">
                      {formatMoney(e.amount, currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}

type Person = { id: string; name: string }

interface FormState {
  amount: string
  category: SpendCategory
  title: string
  day: string
  notes: string
  paidBy: string
  mode: 'equal' | 'exact'
  selected: string[]
  exact: Record<string, string>
}

function initialState(expense: ExpenseView | null, trip: TripView, userId: string): FormState {
  if (expense) {
    return {
      amount: expense.amount,
      category: expense.category,
      title: expense.title,
      day: expense.day,
      notes: expense.notes,
      paidBy: expense.paidBy,
      mode: expense.splitMode,
      selected: expense.shares.map((s) => s.userId),
      exact: Object.fromEntries(expense.shares.map((s) => [s.userId, s.amount])),
    }
  }
  return {
    amount: '',
    category: 'food',
    title: '',
    day: defaultExpenseDay(trip.startDay, trip.endDay, todayIst()),
    notes: '',
    paidBy: userId,
    mode: 'equal',
    selected: trip.members.map((m) => m.userId),
    exact: {},
  }
}

type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The expense to read or change, or null to log a new one. */
  expense: ExpenseView | null
  trip: TripView
  userId: string
  nameOf: PersonName
  onCreate: (input: CreateExpenseInput) => Promise<void>
  onUpdate: (id: string, patch: PatchExpenseInput) => Promise<void>
  onDelete: (e: ExpenseView) => void
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Log, read or change one expense (AC-3, AC-4, AC-7). Amount first; the split
 * starts as "you paid, everyone shares equally" and "Change split" opens the rest.
 */
export function ExpenseSheet({
  open,
  onOpenChange,
  expense,
  trip,
  userId,
  nameOf,
  onCreate,
  onUpdate,
  onDelete,
}: SheetProps) {
  const formId = React.useId()
  const [form, setForm] = React.useState<FormState>(() => initialState(expense, trip, userId))
  const [splitOpen, setSplitOpen] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [amountError, setAmountError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const newId = React.useRef(uuidv7())
  // A fresh id each time the sheet opens, so a retry after an error cannot double-save.
  React.useEffect(() => {
    if (open) newId.current = uuidv7()
  }, [open])

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(initialState(expense, trip, userId))
      setSplitOpen(false)
      setError(null)
      setAmountError(null)
      setSaving(false)
    }
  }

  const readOnly = expense !== null && !canChangeExpense(expense, userId, trip.myRole)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  // Current members first, then anyone already on this expense who has left (AC-19).
  const people = React.useMemo<Person[]>(() => {
    const out: Person[] = trip.members.map((m) => ({
      id: m.userId,
      name: m.userId === userId ? `${m.name} (you)` : m.name,
    }))
    const have = new Set(out.map((p) => p.id))
    for (const id of [expense?.paidBy, ...(expense?.shares.map((s) => s.userId) ?? [])]) {
      if (id && !have.has(id)) {
        have.add(id)
        out.push({ id, name: `${nameOf(id)} (left the trip)` })
      }
    }
    return out
  }, [trip.members, userId, expense, nameOf])

  const sharers = people.filter((p) => form.selected.includes(p.id))
  const amountOk = positiveMoney.safeParse(form.amount)
  const exactSum = sharers.reduce((acc, p) => {
    const v = positiveMoney.safeParse(form.exact[p.id] ?? '')
    return v.success ? acc.plus(v.data) : acc
  }, new Big(0))
  const unassigned = amountOk.success ? new Big(amountOk.data).minus(exactSum) : null

  const toggleSharer = (id: string, on: boolean) => {
    setForm((f) => {
      const selected = on ? [...f.selected, id] : f.selected.filter((x) => x !== id)
      return { ...f, selected }
    })
  }

  const switchMode = (mode: 'equal' | 'exact') => {
    setForm((f) => {
      if (mode === 'exact' && f.mode === 'equal') {
        // Start from the equal split, so only the odd person's amount needs changing.
        const ok = positiveMoney.safeParse(f.amount)
        const ids = people.filter((p) => f.selected.includes(p.id)).map((p) => p.id)
        const exact =
          ok.success && ids.length > 0
            ? Object.fromEntries(splitEqual(ok.data, ids).map((s) => [s.userId, s.amount]))
            : f.exact
        return { ...f, mode, exact }
      }
      return { ...f, mode }
    })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (readOnly) return
    setError(null)
    setAmountError(null)
    const parsed = positiveMoney.safeParse(form.amount)
    if (!parsed.success) return setAmountError('Enter an amount more than 0, with at most 2 decimals')
    const amount = parsed.data
    if (sharers.length === 0) return setError('Pick at least one person to share it')

    let split: NonNullable<CreateExpenseInput['split']>
    if (form.mode === 'equal') {
      split = { mode: 'equal', userIds: sharers.map((p) => p.id) }
    } else {
      const shares: { userId: string; amount: string }[] = []
      for (const p of sharers) {
        const v = positiveMoney.safeParse(form.exact[p.id] ?? '')
        if (!v.success) return setError(`Enter an amount for ${p.name}, or untick them`)
        shares.push({ userId: p.id, amount: v.data })
      }
      const total = shares.reduce((acc, s) => acc.plus(s.amount), new Big(0))
      if (!total.eq(amount)) return setError(`The shares add up to ${total.toFixed(2)}, not ${amount}`)
      split = { mode: 'exact', shares }
    }

    setSaving(true)
    try {
      if (!expense) {
        await onCreate({
          id: newId.current,
          amount,
          category: form.category,
          title: form.title.trim() || undefined,
          day: form.day,
          notes: form.notes,
          paidBy: form.paidBy,
          split,
        })
      } else {
        const patch: PatchExpenseInput = {}
        if (amount !== expense.amount) patch.amount = amount
        if (form.category !== expense.category) patch.category = form.category
        if (form.title.trim() !== expense.title) patch.title = form.title.trim()
        if (form.day !== expense.day) patch.day = form.day
        if (form.notes !== expense.notes) patch.notes = form.notes
        if (form.paidBy !== expense.paidBy) patch.paidBy = form.paidBy
        const was = expense.shares.map((s) => s.userId)
        const splitChanged =
          form.mode !== expense.splitMode ||
          !sameList(was, split.mode === 'equal' ? split.userIds : split.shares.map((s) => s.userId)) ||
          (split.mode === 'exact' &&
            split.shares.some((s) => expense.shares.find((x) => x.userId === s.userId)?.amount !== s.amount))
        // An equal split with a new amount is shared again by the server; an exact one needs its new shares.
        if (splitChanged || (patch.amount !== undefined && split.mode === 'exact')) patch.split = split
        if (Object.keys(patch).length === 0) return onOpenChange(false)
        await onUpdate(expense.id, patch)
      }
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const everyone =
    form.mode === 'equal' &&
    trip.members.every((m) => form.selected.includes(m.userId)) &&
    sharers.length === trip.members.length
  const summary =
    `Paid by ${form.paidBy === userId ? 'you' : nameOf(form.paidBy)}, ` +
    (form.mode === 'exact'
      ? 'split by amount'
      : everyone
        ? 'split equally among everyone'
        : `split equally among ${sharers.length} ${sharers.length === 1 ? 'person' : 'people'}`)

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={!expense ? 'Log expense' : readOnly ? 'Expense' : 'Edit expense'}
      description={readOnly ? 'Only whoever logged it or the trip owner can change this.' : undefined}
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        ) : (
          <>
            {expense && (
              <Button
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={() => onDelete(expense)}
                disabled={saving}
              >
                <Trash2 aria-hidden />
                Delete expense
              </Button>
            )}
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={saving}>
              Save
            </Button>
          </>
        )
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label={`Amount (${trip.currency})`} error={amountError}>
          <Input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!expense}
            placeholder="Amount"
            disabled={readOnly}
            value={form.amount}
            onChange={(e) => set('amount', e.target.value)}
          />
        </Field>
        <Field label="Category">
          <Select value={form.category} onValueChange={(v) => set('category', v as SpendCategory)} disabled={readOnly}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPEND_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {SPEND_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Title" hint={`Optional. Left blank it is saved as "${expenseTitle(form.title, form.category)}".`}>
          <Input
            name="title"
            autoComplete="off"
            maxLength={CAPS.name}
            disabled={readOnly}
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>
        <Field label="Day">
          <DateField name="day" disabled={readOnly} value={form.day} onValueChange={(v) => set('day', v)} />
        </Field>

        <section aria-label="Split" className="flex flex-col gap-3 rounded-xl bg-muted/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-body-sm">{summary}</p>
            {!readOnly && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                aria-expanded={splitOpen}
                onClick={() => setSplitOpen((o) => !o)}
              >
                {splitOpen ? 'Hide' : 'Change split'}
              </Button>
            )}
          </div>
          {splitOpen && !readOnly && (
            <div className="flex flex-col gap-4">
              <Field label="Paid by">
                <Select value={form.paidBy} onValueChange={(v) => set('paidBy', v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <div role="group" aria-label="How to split" className="inline-flex self-start rounded-full bg-muted p-1">
                {(['equal', 'exact'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={form.mode === m}
                    onClick={() => switchMode(m)}
                    className={cn(
                      'press h-11 rounded-full px-4 text-body font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      form.mode === m ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-background/60',
                    )}
                  >
                    {m === 'equal' ? 'Equally' : 'Exact amounts'}
                  </button>
                ))}
              </div>
              <ul className="flex flex-col">
                {people.map((p) => {
                  const on = form.selected.includes(p.id)
                  return (
                    <li key={p.id} className="flex min-h-12 items-center gap-3">
                      <Checkbox
                        checked={on}
                        onCheckedChange={(v) => toggleSharer(p.id, v === true)}
                        aria-label={`Shares: ${p.name}`}
                      />
                      <span className="min-w-0 flex-1 truncate text-body">{p.name}</span>
                      {form.mode === 'exact' && on && (
                        <Input
                          aria-label={`Amount for ${p.name}`}
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="Amount"
                          className="w-28"
                          value={form.exact[p.id] ?? ''}
                          onChange={(e) => setForm((f) => ({ ...f, exact: { ...f.exact, [p.id]: e.target.value } }))}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
              {form.mode === 'exact' && unassigned && (
                <p className="text-body-sm" aria-live="polite">
                  {unassigned.eq(0)
                    ? 'The whole amount is assigned'
                    : unassigned.gt(0)
                      ? `${formatMoney(unassigned.toFixed(2), trip.currency)} still unassigned`
                      : `${formatMoney(unassigned.abs().toFixed(2), trip.currency)} over the total`}
                </p>
              )}
            </div>
          )}
        </section>

        <Field label="Notes" hint="Optional.">
          <Textarea
            name="notes"
            rows={3}
            maxLength={EXPENSE_NOTES_CAP}
            disabled={readOnly}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
