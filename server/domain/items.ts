import type { z } from 'zod'
import { sortKeyBetween } from '../../shared/order.js'
import {
  itemDoc,
  spanInsideTrip,
  type CreateItemInput,
  type ItemDoc,
  type ItemView,
  type PatchItemInput,
  type TripDoc,
} from '../../shared/schema/index.js'
import type { createItemInput, patchItemInput } from '../../shared/schema/item-api.js'
import { addDays, daysBetween, istClockOf, istMoment } from '../../shared/time.js'
import { ApiError } from '../errors.js'

/**
 * Pure itinerary rules for spec 0006: no database. server/items/items.ts reads
 * and writes through tripScope and calls these.
 */

type CreateParsed = z.output<typeof createItemInput>
type PatchParsed = z.output<typeof patchItemInput>
type TripDates = Pick<TripDoc, 'startDay' | 'endDay' | 'categories'>

/** The group's view of an item: every field, plus its India start and end times for the form. */
export function toItemView(doc: ItemDoc): ItemView {
  const { _id, ...rest } = doc
  return {
    ...rest,
    id: _id,
    startTime: doc.startAt ? istClockOf(doc.startAt) : null,
    endTime: doc.endAt ? istClockOf(doc.endAt) : null,
  }
}

/** The key that puts an item after every other item in its day. */
export function keyAtEnd(lastKey: string | null): string {
  return sortKeyBetween(lastKey, null)
}

interface Neighbour {
  _id: string
  startDay: string | null
  startAt: string | null
  sortKey: string
}

/**
 * The new key for a dragged item (AC-6): between its new neighbours when they
 * are still untimed, in the same day, and in order; otherwise the end of the
 * day, so a companion's move made meanwhile never produces a broken key.
 */
export function moveKey(
  moved: Neighbour,
  before: Neighbour | null,
  after: Neighbour | null,
  lastKeyInDay: string | null,
): string {
  const fits = (n: Neighbour | null) =>
    n === null || (n._id !== moved._id && n.startAt === null && n.startDay === moved.startDay)
  const ordered = !before || !after || before.sortKey < after.sortKey
  if (fits(before) && fits(after) && ordered && (before || after)) {
    return sortKeyBetween(before?.sortKey ?? null, after?.sortKey ?? null)
  }
  return keyAtEnd(lastKeyInDay)
}

/** Maps schema issue paths to the sheet's field names, so errors land next to the right field. */
const FIELD_FOR: Record<string, string> = { startAt: 'startTime', endAt: 'endTime' }

/** The end time's own messages (spec 0010, AC-17), clearer than the schema's. */
const END_MESSAGES: Record<string, string> = {
  'needs a start time': 'Add a start time first',
  'must not be before the start time': 'End time must not be before the start time',
}

function invalid(doc: ItemDoc): never {
  const parsed = itemDoc.safeParse(doc)
  const fields: Record<string, string> = {}
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const key = String(issue.path[0] ?? '_')
    const field = FIELD_FOR[key] ?? key
    fields[field] ??= field === 'endTime' ? (END_MESSAGES[issue.message] ?? issue.message) : issue.message
  }
  const first = Object.values(fields)[0] ?? 'The item is not valid'
  throw new ApiError('validation_error', first, fields)
}

/** Checks an item against its schema and the trip: days inside the dates, a known category (AC-12). */
export function checkItem(doc: ItemDoc, trip: TripDates): ItemDoc {
  if (!itemDoc.safeParse(doc).success) invalid(doc)
  if (!spanInsideTrip(doc, trip)) {
    const startInside = doc.startDay !== null && doc.startDay >= trip.startDay && doc.startDay <= trip.endDay
    if (!startInside)
      throw new ApiError('validation_error', 'Pick a day inside the trip', { startDay: 'Pick a day inside the trip' })
    const msg = "The last day can't be after the trip ends"
    throw new ApiError('validation_error', msg, { endDay: msg })
  }
  if (doc.categoryId !== null && !trip.categories.some((c) => c.id === doc.categoryId)) {
    const msg = 'That category no longer exists. Pick another one'
    throw new ApiError('validation_error', msg, { categoryId: msg })
  }
  return doc
}

const placeOf = (p: CreateParsed['place']): ItemDoc['place'] =>
  p
    ? { name: p.name, ...(p.address ? { address: p.address } : {}), ...(p.mapsUrl ? { mapsUrl: p.mapsUrl } : {}) }
    : null

/** The end moment from an India clock time on the item's last day (spec 0010, AC-17). */
const endMoment = (doc: Pick<ItemDoc, 'startDay' | 'endDay' | 'startAt'>, clock: string | null): string | null =>
  clock && doc.startDay ? istMoment(doc.endDay ?? doc.startDay, clock) : null

function needsStart(doc: ItemDoc, clock: string | null): void {
  if (clock && !doc.startAt) {
    throw new ApiError('validation_error', 'Add a start time first', { endTime: 'Add a start time first' })
  }
}

/** A new item from the create body (AC-3). `endKey` is the key after the last item in its day. */
export function newItemDoc(
  input: CreateParsed,
  trip: TripDates & { _id: string },
  userId: string,
  now: string,
  endKey: string,
): ItemDoc {
  const startDay = input.startDay ?? null
  const startTime = startDay ? (input.startTime ?? null) : null
  const doc: ItemDoc = {
    _id: input.id,
    tripId: trip._id,
    title: input.title,
    categoryId: input.categoryId ?? null,
    startDay,
    endDay: startDay ? (input.endDay ?? null) : null,
    startAt: startDay && startTime ? istMoment(startDay, startTime) : null,
    endAt: null,
    sortKey: input.sortKey ?? endKey,
    place: placeOf(input.place),
    notes: input.notes ?? '',
    publicTip: input.publicTip?.trim() ? input.publicTip : null,
    estimatedCost: input.estimatedCost ?? null,
    travelMinutes: input.travelMinutes ?? null,
    doneOverride: null,
    createdAt: now,
    updatedAt: now,
    createdBy: userId,
    updatedBy: userId,
  }
  const endClock = input.endTime ?? null
  needsStart(doc, endClock)
  doc.endAt = endMoment(doc, endClock)
  return checkItem(doc, trip)
}

/**
 * Applies a patch to an item (AC-4). Changing only the day keeps the India
 * clock time and the length of a multi day item; clearing the day clears the
 * time and last day. `needsNewKey` tells the caller the item moved to another
 * day, so it goes to the end of that day.
 */
export function applyItemPatch(
  old: ItemDoc,
  patch: PatchParsed,
  trip: TripDates,
  userId: string,
  now: string,
): { doc: ItemDoc; needsNewKey: boolean } {
  const has = <K extends keyof PatchParsed>(k: K) => patch[k] !== undefined
  const startDay = has('startDay') ? patch.startDay! : old.startDay
  const next: ItemDoc = { ...old, updatedAt: now, updatedBy: userId }

  if (has('title')) next.title = patch.title!
  if (has('categoryId')) next.categoryId = patch.categoryId!
  if (has('place')) next.place = placeOf(patch.place)
  if (has('notes')) next.notes = patch.notes!
  if (has('publicTip')) next.publicTip = patch.publicTip?.trim() ? patch.publicTip : null
  if (has('estimatedCost')) next.estimatedCost = patch.estimatedCost!
  if (has('travelMinutes')) next.travelMinutes = patch.travelMinutes!

  next.startDay = startDay
  if (startDay === null) {
    next.endDay = null
    next.startAt = null
    next.endAt = null
  } else {
    if (has('endDay')) next.endDay = patch.endDay!
    else if (old.endDay && old.startDay && old.startDay !== startDay)
      next.endDay = addDays(old.endDay, daysBetween(old.startDay, startDay))
    else if (!old.startDay) next.endDay = null
    const clock = has('startTime') ? patch.startTime! : old.startAt ? istClockOf(old.startAt) : null
    next.startAt = clock ? istMoment(startDay, clock) : null
    // The end keeps its clock time on the new last day (spec 0010, AC-17); no start time clears it.
    const endClock = has('endTime') ? patch.endTime! : old.endAt ? istClockOf(old.endAt) : null
    if (has('endTime')) needsStart(next, endClock)
    next.endAt = next.startAt ? endMoment(next, endClock) : null
  }

  return { doc: checkItem(next, trip), needsNewKey: startDay !== old.startDay }
}

/** The top level fields that differ, for a per field `$set` (spec 0002). */
export function changedItemFields(before: ItemDoc, after: ItemDoc): Partial<ItemDoc> {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(after) as (keyof ItemDoc)[]) {
    if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) out[k] = after[k]
  }
  return out as Partial<ItemDoc>
}

export type { CreateItemInput, PatchItemInput }
