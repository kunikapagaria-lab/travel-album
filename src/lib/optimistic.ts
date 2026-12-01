import type { QueryClient } from '@tanstack/react-query'
import { ZodError, type ZodType } from 'zod'
import { applyBookingPatch, newBookingDoc, toBookingView } from '../../server/domain/bookings.js'
import { applyItemPatch, keyAtEnd, newItemDoc, toItemView } from '../../server/domain/items.js'
import { applyPackingPatch, newPackingDoc } from '../../server/domain/packing.js'
import { keysAtEnd, lastKeyOf, keyAtEnd as packingKeyAtEnd } from '../../shared/packing-rules.js'
import { LIMITS } from '../../shared/limits.js'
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
    const doc = newItemDoc(parsed, { ...trip, _id: tripId }, me().id, nowIso(), keyAtEnd(lastKeyIn(items, parsed.startDay ?? null)))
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
  const view = checked(() => toBookingView(newBookingDoc(parse(createBookingInput, input), membersOf(trip), me().id, nowIso())))
  upsertIn(qc, ['bookings', tripId], view)
}

export function applyUpdateBooking(qc: QueryClient, tripId: string, bookingId: string, patch: PatchBookingInput) {
  const trip = tripOf(qc, tripId)
  const old = qc.getQueryData<BookingView[]>(['bookings', tripId])?.find((x) => x.id === bookingId)
  if (!trip || !old) return
  const view = checked(() => {
    const doc = applyBookingPatch(bookingDocOf(old), parse(patchBookingInput, patch), membersOf(trip), me().id, nowIso())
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
const memberIdsOf = (trip: TripView | undefined, userId: string) => (trip ? trip.members.map((m) => m.userId) : [userId])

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
      newPackingDoc(i, tripId, userId, memberIdsOf(tripOf(qc, tripId), userId), onList.map((x) => x.section), packingKeyAtEnd(lastKeyOf(onList)), nowIso()),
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
      toPackingView(newPackingDoc({ id: n.id, list: i.list, text: n.text, section: i.section, assigneeId: null }, tripId, userId, memberIds, sections, keys[k]!, now)),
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
    const doc = applyPackingPatch(packingDocOf(tripId, old, userId), p, userId, memberIdsOf(tripOf(qc, tripId), userId), sections, nowIso())
    return toPackingView(doc)
  })
  upsertIn<PackingItemView>(qc, ['packing', tripId], view)
}

export function applyUntickPacking(qc: QueryClient, tripId: string, list: PackingList) {
  const userId = me().id
  const now = nowIso()
  qc.setQueryData<PackingItemView[]>(['packing', tripId], (old) =>
    old?.map((x) => (x.list === list && x.packed ? { ...x, packed: false, packedBy: null, updatedAt: now, updatedBy: userId } : x)),
  )
}

// ---------------------------------------------------------------- trips

function profilesFor(trip: TripView | null): Profiles {
  const map = new Map<string, { name: string; email: string | null; image: string | null }>()
  for (const m of trip?.members ?? []) map.set(m.userId, { name: m.name, email: m.email, image: m.image })
  const u = me()
  map.set(u.id, { name: u.name, email: u.email, image: u.image })
  return map
}

/** A new trip shows at once on home and as its own page (owner, default categories, initial stage). */
export function applyCreateTrip(qc: QueryClient, input: CreateTripInput) {
  const { view, card } = checked(() => {
    const parsed = parse(createTripInput, input)
    // The server fills in a picked place photo; offline the trip starts on its gradient.
    const doc = newTripDoc(parsed, me().id, 'pending', nowIso(), null)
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
        ? { ...c, name: next.name, destinations: next.destinations, startDay: next.startDay, endDay: next.endDay, cover: next.cover, coverPhoto: next.coverPhoto, stage: next.stage }
        : c,
    ),
  )
}
