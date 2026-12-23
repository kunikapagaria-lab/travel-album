import type { QueryClient } from '@tanstack/react-query'
import { ZodError, type ZodType } from 'zod'
import { applyBookingPatch, newBookingDoc, toBookingView } from '../../server/domain/bookings.js'
import { applyItemPatch, keyAtEnd, newItemDoc, toItemView } from '../../server/domain/items.js'
import { applyPackingPatch, newPackingDoc } from '../../server/domain/packing.js'
import { applyExpensePatch, assertCanChange, newExpenseDoc, newSettlementDoc } from '../../server/domain/money.js'
import { applyTodoPatch, newTodoDoc } from '../../server/domain/todos.js'
import { keysAtEnd, lastKeyOf, keyAtEnd as packingKeyAtEnd } from '../../shared/packing-rules.js'
import { LIMITS } from '../../shared/limits.js'
import { canDeleteSettlement } from '../../shared/spend.js'
import { newTripDoc, toTripCard, toTripView, type Profiles } from '../../server/domain/trip-view.js'
import { ApiError } from '../../server/errors.js'
import {
  bookingDoc,
  contactDoc,
  createBookingInput,
  bulkPackingInput,
  createContactInput,
  createPackingInput,
  createItemInput,
  createTripInput,
  patchBookingInput,
  patchContactInput,
  patchPackingInput,
  patchItemInput,
  toContactView,
  toPackingView,
  bulkTodoInput,
  createExpenseInput,
  createSettlementInput,
  patchExpenseInput,
  toExpenseView,
  toSettlementView,
  type CreateExpenseInput,
  type CreateSettlementInput,
  type ExpenseDoc,
  type ExpenseView,
  type MoneyView,
  type PatchExpenseInput,
  type SettlementView,
  createTodoInput,
  patchTodoInput,
  toTodoView,
  type BulkTodoInput,
  type CreateTodoInput,
  type PatchTodoInput,
  type TodoDoc,
  type TodoList,
  type TodoView,
  type BookingDoc,
  type BookingView,
  type ContactDoc,
  type ContactView,
  type CreateBookingInput,
  type BulkPackingInput,
  type CreateContactInput,
  type CreatePackingInput,
  type PackingItemDoc,
  type PackingItemView,
  type PackingList,
  type PatchPackingInput,
  type CreateItemInput,
  type CreateTripInput,
  type ItemDoc,
  type ItemView,
  type PatchBookingInput,
  type PatchContactInput,
  type PatchItemInput,
  type TripCard,
  type TripView,
} from '../../shared/schema/index.js'
import { ApiRequestError } from './api-error.js'
import { readLastUser } from './session.js'

/*
 * Relative imports with .js so the server's test config can check this module too.
 */

/**
 * Builds the record a change will produce, on the phone, so it shows at once
 * and offline (spec 0011, AC-6). Each builder runs the server's own pure rules
 * (server/domain), so the result matches what the server will store; the
 * server's answer replaces it when it lands. A rule the server would refuse
 * throws here too, as the same ApiRequestError the form already shows.
 */

const nowIso = () => new Date().toISOString()

function me() {
  const u = readLastUser()
  if (!u) throw new ApiRequestError(401, 'unauthorized', 'Sign in again')
  return u
}

/** Turns a server or schema refusal into the error the forms already understand. */
function refuse(e: unknown): never {
  if (e instanceof ApiError) throw new ApiRequestError(400, 'validation_error', e.message, e.fields)
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {}
    for (const issue of e.issues) fields[String(issue.path[0] ?? '_')] ??= issue.message
    throw new ApiRequestError(400, 'validation_error', e.issues[0]?.message ?? 'Check the form', fields)
  }
  throw e
}

function checked<T>(fn: () => T): T {
  try {
    return fn()
  } catch (e) {
    refuse(e)
  }
}

const parse = <S extends ZodType>(schema: S, input: unknown) => schema.parse(input) as S['_output']

export const tripOf = (qc: QueryClient, tripId: string) => qc.getQueryData<TripView>(['trip', tripId])

function upsertIn<T extends { id: string }>(qc: QueryClient, key: readonly unknown[], row: T) {
  qc.setQueryData<T[]>(key, (old) => (old ? [...old.filter((x) => x.id !== row.id), row] : [row]))
}

// ---------------------------------------------------------------- items

const itemDocOf = (v: ItemView): ItemDoc => {
  const { id, startTime: _s, endTime: _e, ...rest } = v
  return { _id: id, ...rest } as ItemDoc
}

function lastKeyIn(items: readonly ItemView[], day: string | null, exceptId?: string): string | null {
  let last: string | null = null
  for (const x of items) {
    if (x.startDay !== day || x.id === exceptId) continue
    if (last === null || x.sortKey > last) last = x.sortKey
  }
  return last
}

export function applyCreateItem(qc: QueryClient, tripId: string, input: CreateItemInput) {
  const trip = tripOf(qc, tripId)
  if (!trip) return
  const items = qc.getQueryData<ItemView[]>(['items', tripId]) ?? []
  const view = checked(() => {
    const parsed = parse(createItemInput, input)
    const doc = newItemDoc(
      parsed,
      { ...trip, _id: tripId },
      me().id,
      nowIso(),
      keyAtEnd(lastKeyIn(items, parsed.startDay ?? null)),
    )
    return toItemView(doc)
  })
  upsertIn(qc, ['items', tripId], view)
}

export function applyUpdateItem(qc: QueryClient, tripId: string, itemId: string, patch: PatchItemInput) {
  const trip = tripOf(qc, tripId)
  const items = qc.getQueryData<ItemView[]>(['items', tripId])
  const old = items?.find((x) => x.id === itemId)
  if (!trip || !items || !old) return
  const view = checked(() => {
    const parsed = parse(patchItemInput, patch)
    const { doc, needsNewKey } = applyItemPatch(itemDocOf(old), parsed, trip, me().id, nowIso())
    if (needsNewKey) doc.sortKey = keyAtEnd(lastKeyIn(items, doc.startDay, itemId))
    return toItemView(doc)
  })
  upsertIn(qc, ['items', tripId], view)
}

// ---------------------------------------------------------------- bookings

const bookingDocOf = (v: BookingView): BookingDoc => {
  const { id, startTime: _s, endTime: _e, attachments: _a, ...rest } = v
  return { _id: id, ...rest } as unknown as BookingDoc
}

const membersOf = (trip: TripView) => ({ _id: trip.id, members: trip.members })

export function applyCreateBooking(qc: QueryClient, tripId: string, input: CreateBookingInput) {
  const trip = tripOf(qc, tripId)
  if (!trip) return
  const view = checked(() =>
    toBookingView(newBookingDoc(parse(createBookingInput, input), membersOf(trip), me().id, nowIso())),
  )
  upsertIn(qc, ['bookings', tripId], view)
}

export function applyUpdateBooking(qc: QueryClient, tripId: string, bookingId: string, patch: PatchBookingInput) {
  const trip = tripOf(qc, tripId)
  const old = qc.getQueryData<BookingView[]>(['bookings', tripId])?.find((x) => x.id === bookingId)
  if (!trip || !old) return
  const view = checked(() => {
    const doc = applyBookingPatch(
      bookingDocOf(old),
      parse(patchBookingInput, patch),
      membersOf(trip),
      me().id,
      nowIso(),
    )
    bookingDoc.parse(doc)
    return { ...toBookingView(doc), attachments: old.attachments }
  })
  upsertIn(qc, ['bookings', tripId], view)
}

// ---------------------------------------------------------------- contacts

export function applyCreateContact(qc: QueryClient, tripId: string, input: CreateContactInput) {
  const view = checked(() => {
    const i = parse(createContactInput, input)
    const now = nowIso()
    const userId = me().id
    const doc: ContactDoc = contactDoc.parse({
      _id: i.id,
      tripId,
      name: i.name,
      role: i.role,
      phone: i.phone,
      hasWhatsApp: i.hasWhatsApp,
      notes: i.notes,
      link: i.link,
      createdAt: now,
      updatedAt: now,
      createdBy: userId,
      updatedBy: userId,
    })
    return toContactView(doc)
  })
  upsertIn<ContactView>(qc, ['contacts', tripId], view)
}

export function applyUpdateContact(qc: QueryClient, tripId: string, contactId: string, patch: PatchContactInput) {
  const old = qc.getQueryData<ContactView[]>(['contacts', tripId])?.find((x) => x.id === contactId)
  if (!old) return
  const view = checked(() => {
    const p = parse(patchContactInput, patch)
    const set = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined))
    return { ...old, ...set, updatedAt: nowIso(), updatedBy: me().id } as ContactView
  })
  upsertIn<ContactView>(qc, ['contacts', tripId], view)
}

// ---------------------------------------------------------------- packing (spec 0013)

const packingDocOf = (tripId: string, v: PackingItemView, userId: string): PackingItemDoc => {
  const { id, list, ...rest } = v
  return { _id: id, tripId, ownerId: list === 'shared' ? null : userId, ...rest }
}

const packingNow = (qc: QueryClient, tripId: string) => qc.getQueryData<PackingItemView[]>(['packing', tripId]) ?? []
const memberIdsOf = (trip: TripView | undefined, userId: string) =>
  trip ? trip.members.map((m) => m.userId) : [userId]

function limitCheck(onList: readonly PackingItemView[], list: PackingList, adding: number) {
  const room = Math.max(0, LIMITS.packingItems - onList.length)
  if (adding <= room) return
  const message =
    adding === 1
      ? `${list === 'shared' ? 'The shared list' : 'Your list'} already has ${LIMITS.packingItems} items`
      : `You can add ${room} more ${room === 1 ? 'item' : 'items'} to this list; your paste has ${adding}`
  throw new ApiRequestError(409, 'conflict', message)
}

export function applyCreatePacking(qc: QueryClient, tripId: string, input: CreatePackingInput) {
  const view = checked(() => {
    const i = parse(createPackingInput, input)
    const items = packingNow(qc, tripId)
    const onList = items.filter((x) => x.list === i.list)
    if (items.some((x) => x.id === i.id)) return items.find((x) => x.id === i.id)!
    limitCheck(onList, i.list, 1)
    const userId = me().id
    return toPackingView(
      newPackingDoc(
        i,
        tripId,
        userId,
        memberIdsOf(tripOf(qc, tripId), userId),
        onList.map((x) => x.section),
        packingKeyAtEnd(lastKeyOf(onList)),
        nowIso(),
      ),
    )
  })
  upsertIn<PackingItemView>(qc, ['packing', tripId], view)
}

export function applyBulkPacking(qc: QueryClient, tripId: string, input: BulkPackingInput) {
  const views = checked(() => {
    const i = parse(bulkPackingInput, input)
    const items = packingNow(qc, tripId)
    const onList = items.filter((x) => x.list === i.list)
    const fresh = i.items.filter((n) => !items.some((x) => x.id === n.id))
    limitCheck(onList, i.list, fresh.length)
    const userId = me().id
    const memberIds = memberIdsOf(tripOf(qc, tripId), userId)
    const sections = onList.map((x) => x.section)
    const keys = keysAtEnd(lastKeyOf(onList), fresh.length)
    const now = nowIso()
    return fresh.map((n, k) =>
      toPackingView(
        newPackingDoc(
          { id: n.id, list: i.list, text: n.text, section: i.section, assigneeId: null },
          tripId,
          userId,
          memberIds,
          sections,
          keys[k]!,
          now,
        ),
      ),
    )
  })
  qc.setQueryData<PackingItemView[]>(['packing', tripId], (old) => [...(old ?? []), ...views])
}

export function applyUpdatePacking(qc: QueryClient, tripId: string, itemId: string, patch: PatchPackingInput) {
  const items = packingNow(qc, tripId)
  const old = items.find((x) => x.id === itemId)
  if (!old) return
  const view = checked(() => {
    const p = parse(patchPackingInput, patch)
    const userId = me().id
    const sections = items.filter((x) => x.list === old.list).map((x) => x.section)
    const doc = applyPackingPatch(
      packingDocOf(tripId, old, userId),
      p,
      userId,
      memberIdsOf(tripOf(qc, tripId), userId),
      sections,
      nowIso(),
    )
    return toPackingView(doc)
  })
  upsertIn<PackingItemView>(qc, ['packing', tripId], view)
}

export function applyUntickPacking(qc: QueryClient, tripId: string, list: PackingList) {
  const userId = me().id
  const now = nowIso()
  qc.setQueryData<PackingItemView[]>(['packing', tripId], (old) =>
    old?.map((x) =>
      x.list === list && x.packed ? { ...x, packed: false, packedBy: null, updatedAt: now, updatedBy: userId } : x,
    ),
  )
}

// ---------------------------------------------------------------- to dos (spec 0014)

const todoDocOf = (tripId: string, v: TodoView, userId: string): TodoDoc => {
  const { id, list, doneByName: _name, ...rest } = v
  return { _id: id, tripId, ownerId: list === 'shared' ? null : userId, ...rest }
}

const todosNow = (qc: QueryClient, tripId: string) => qc.getQueryData<TodoView[]>(['todos', tripId]) ?? []

function todoLimitCheck(onList: readonly TodoView[], list: TodoList, adding: number) {
  const room = Math.max(0, LIMITS.todos - onList.length)
  if (adding <= room) return
  const message =
    adding === 1
      ? `${list === 'shared' ? 'The shared list' : 'Your list'} already has ${LIMITS.todos} tasks`
      : `You can add ${room} more ${room === 1 ? 'task' : 'tasks'} to this list; your paste has ${adding}`
  throw new ApiRequestError(409, 'conflict', message)
}

export function applyCreateTodo(qc: QueryClient, tripId: string, input: CreateTodoInput) {
  const view = checked(() => {
    const i = parse(createTodoInput, input)
    const items = todosNow(qc, tripId)
    const onList = items.filter((x) => x.list === i.list)
    if (items.some((x) => x.id === i.id)) return items.find((x) => x.id === i.id)!
    todoLimitCheck(onList, i.list, 1)
    const userId = me().id
    return toTodoView(
      newTodoDoc(
        i,
        tripId,
        userId,
        memberIdsOf(tripOf(qc, tripId), userId),
        packingKeyAtEnd(lastKeyOf(onList)),
        nowIso(),
      ),
    )
  })
  upsertIn<TodoView>(qc, ['todos', tripId], view)
}

export function applyBulkTodos(qc: QueryClient, tripId: string, input: BulkTodoInput) {
  const views = checked(() => {
    const i = parse(bulkTodoInput, input)
    const items = todosNow(qc, tripId)
    const onList = items.filter((x) => x.list === i.list)
    const fresh = i.items.filter((n) => !items.some((x) => x.id === n.id))
    todoLimitCheck(onList, i.list, fresh.length)
    const userId = me().id
    const memberIds = memberIdsOf(tripOf(qc, tripId), userId)
    const keys = keysAtEnd(lastKeyOf(onList), fresh.length)
    const now = nowIso()
    return fresh.map((n, k) =>
      toTodoView(
        newTodoDoc(
          { id: n.id, list: i.list, text: n.text, assigneeId: null },
          tripId,
          userId,
          memberIds,
          keys[k]!,
          now,
        ),
      ),
    )
  })
  qc.setQueryData<TodoView[]>(['todos', tripId], (old) => [...(old ?? []), ...views])
}

export function applyUpdateTodo(qc: QueryClient, tripId: string, todoId: string, patch: PatchTodoInput) {
  const old = todosNow(qc, tripId).find((x) => x.id === todoId)
  if (!old) return
  const view = checked(() => {
    const p = parse(patchTodoInput, patch)
    const userId = me().id
    return toTodoView(
      applyTodoPatch(todoDocOf(tripId, old, userId), p, userId, memberIdsOf(tripOf(qc, tripId), userId), nowIso()),
    )
  })
  upsertIn<TodoView>(qc, ['todos', tripId], view)
}

export function applyReopenTodos(qc: QueryClient, tripId: string, list: TodoList) {
  const userId = me().id
  const now = nowIso()
  qc.setQueryData<TodoView[]>(['todos', tripId], (old) =>
    old?.map((x) =>
      x.list === list && x.done ? { ...x, done: false, doneBy: null, updatedAt: now, updatedBy: userId } : x,
    ),
  )
}

// ---------------------------------------------------------------- money (spec 0015)

const MONEY_KEY = (tripId: string) => ['money', tripId] as const
const EMPTY_MONEY: MoneyView = { expenses: [], settlements: [], formerMembers: [] }
const moneyNow = (qc: QueryClient, tripId: string): MoneyView =>
  qc.getQueryData<MoneyView>(MONEY_KEY(tripId)) ?? EMPTY_MONEY
const setMoney = (qc: QueryClient, tripId: string, fn: (m: MoneyView) => MoneyView) =>
  qc.setQueryData<MoneyView>(MONEY_KEY(tripId), (old) => fn(old ?? EMPTY_MONEY))

const expenseDocOf = (tripId: string, v: ExpenseView): ExpenseDoc => {
  const { id, ...rest } = v
  return { _id: id, tripId, ...rest }
}

const roleHere = (qc: QueryClient, tripId: string) => tripOf(qc, tripId)?.myRole ?? 'editor'

export function applyCreateExpense(qc: QueryClient, tripId: string, input: CreateExpenseInput) {
  const view = checked(() => {
    const i = parse(createExpenseInput, input)
    const money = moneyNow(qc, tripId)
    const same = money.expenses.find((x) => x.id === i.id)
    if (same) return same
    if (money.expenses.length >= LIMITS.expenses) {
      throw new ApiRequestError(409, 'conflict', `This trip already has ${LIMITS.expenses} expenses`)
    }
    const userId = me().id
    const trip = tripOf(qc, tripId)
    return toExpenseView(newExpenseDoc(i, tripId, userId, memberIdsOf(trip, userId), nowIso(), trip?.currency))
  })
  setMoney(qc, tripId, (m) => ({ ...m, expenses: [...m.expenses.filter((x) => x.id !== view.id), view] }))
}

export function applyUpdateExpense(qc: QueryClient, tripId: string, expenseId: string, patch: PatchExpenseInput) {
  const old = moneyNow(qc, tripId).expenses.find((x) => x.id === expenseId)
  if (!old) return
  const view = checked(() => {
    const p = parse(patchExpenseInput, patch)
    const userId = me().id
    const doc = expenseDocOf(tripId, old)
    assertCanChange(doc, userId, roleHere(qc, tripId))
    const trip = tripOf(qc, tripId)
    return toExpenseView(applyExpensePatch(doc, p, userId, memberIdsOf(trip, userId), nowIso(), trip?.currency))
  })
  setMoney(qc, tripId, (m) => ({ ...m, expenses: [...m.expenses.filter((x) => x.id !== view.id), view] }))
}

export function applyDeleteExpense(qc: QueryClient, tripId: string, expenseId: string) {
  const old = moneyNow(qc, tripId).expenses.find((x) => x.id === expenseId)
  if (old) checked(() => assertCanChange(old, me().id, roleHere(qc, tripId)))
  setMoney(qc, tripId, (m) => ({ ...m, expenses: m.expenses.filter((x) => x.id !== expenseId) }))
}

export function applyCreateSettlement(qc: QueryClient, tripId: string, input: CreateSettlementInput) {
  const view: SettlementView = checked(() => {
    const i = parse(createSettlementInput, input)
    const money = moneyNow(qc, tripId)
    const same = money.settlements.find((x) => x.id === i.id)
    if (same) return same
    if (money.settlements.length >= LIMITS.settlements) {
      throw new ApiRequestError(409, 'conflict', `This trip already has ${LIMITS.settlements} payments recorded`)
    }
    const userId = me().id
    const known = [...memberIdsOf(tripOf(qc, tripId), userId), ...money.formerMembers.map((f) => f.userId)]
    return toSettlementView(newSettlementDoc(i, tripId, userId, roleHere(qc, tripId), known, nowIso()))
  })
  setMoney(qc, tripId, (m) => ({ ...m, settlements: [...m.settlements.filter((x) => x.id !== view.id), view] }))
}

export function applyDeleteSettlement(qc: QueryClient, tripId: string, settlementId: string) {
  const old = moneyNow(qc, tripId).settlements.find((x) => x.id === settlementId)
  if (old) {
    checked(() => {
      if (!canDeleteSettlement(old, me().id, roleHere(qc, tripId))) {
        throw new ApiError(
          'forbidden',
          'Only the people in this payment, whoever recorded it or the trip owner can delete it',
        )
      }
    })
  }
  setMoney(qc, tripId, (m) => ({ ...m, settlements: m.settlements.filter((x) => x.id !== settlementId) }))
}

// ---------------------------------------------------------------- trips

function profilesFor(trip: TripView | null): Profiles {
  const map = new Map<string, { name: string; email: string | null; image: string | null }>()
  for (const m of trip?.members ?? []) map.set(m.userId, { name: m.name, email: m.email, image: m.image })
  const u = me()
  map.set(u.id, { name: u.name, email: u.email, image: u.image })
  return map
}

const PENDING_INVITE = 'x'.repeat(43)

/** A new trip shows at once on home and as its own page (owner, default categories, initial stage). */
export function applyCreateTrip(qc: QueryClient, input: CreateTripInput) {
  const { view, card } = checked(() => {
    const parsed = parse(createTripInput, input)
    // The server fills in a picked place photo; offline the trip starts on its gradient.
    // The real invite link comes from the server; this placeholder only has to pass the doc's 43 character rule.
    const doc = newTripDoc(parsed, me().id, PENDING_INVITE, nowIso(), null)
    const profiles = profilesFor(null)
    return { view: { ...toTripView(doc, profiles, me().id), inviteToken: null }, card: toTripCard(doc, profiles) }
  })
  qc.setQueryData(['trip', view.id], view)
  qc.setQueryData<TripCard[]>(['trips'], (old) => (old ? [...old.filter((t) => t.id !== card.id), card] : [card]))
}

/** Applies a trip change to its page and its home card. Moving items for new dates happens on the server. */
export function patchTripView(qc: QueryClient, tripId: string, change: (t: TripView) => TripView) {
  const trip = tripOf(qc, tripId)
  if (!trip) return
  const next = change(trip)
  qc.setQueryData(['trip', tripId], next)
  qc.setQueryData<TripCard[]>(['trips'], (old) =>
    old?.map((c) =>
      c.id === tripId
        ? {
            ...c,
            name: next.name,
            destinations: next.destinations,
            startDay: next.startDay,
            endDay: next.endDay,
            cover: next.cover,
            coverPhoto: next.coverPhoto,
            stage: next.stage,
          }
        : c,
    ),
  )
}
