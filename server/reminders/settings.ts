import type { z } from 'zod'
import { TRIP_NOT_FOUND } from '../../shared/errors.js'
import {
  defaultReminderSettings,
  MAX_MUTED_TRIPS,
  type ReminderSettings,
  type ReminderSettingsDoc,
  type reminderSettingsInput,
} from '../../shared/schema/index.js'
import { reminderSettings, trips } from '../collections.js'
import { ApiError } from '../errors.js'

/**
 * Each person's reminder settings (spec 0012, AC-10, AC-11, AC-14). Private:
 * every query is keyed by the session user's id, never an id from the request.
 */

const nowIso = () => new Date().toISOString()

function toSettings(doc: ReminderSettingsDoc | null): ReminderSettings {
  if (!doc) return defaultReminderSettings()
  return {
    beforeItem: doc.beforeItem,
    morningSummary: doc.morningSummary,
    leaveBy: doc.leaveBy,
    leadMinutes: doc.leadMinutes,
    flightLeadMinutes: doc.flightLeadMinutes,
    morningTime: doc.morningTime,
    mutedTripIds: doc.mutedTripIds,
  }
}

/** Your settings, with defaults filled in when you never saved any. */
export async function getSettings(userId: string): Promise<ReminderSettings> {
  return toSettings(await reminderSettings.findOne({ _id: userId }))
}

/** The ids among these that are trips the user is a member of. */
async function tripsIn(userId: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const found = await trips
    .find({ _id: { $in: [...ids] }, 'members.userId': userId }, { projection: { _id: 1 } })
    .toArray()
  return new Set(found.map((t) => t._id))
}

/**
 * Saves the whole settings document (AC-10). Muted ids for trips you are not
 * in (or no longer in) are dropped silently, so a stale cache never blocks a save (AC-14).
 */
export async function putSettings(
  userId: string,
  input: z.output<typeof reminderSettingsInput>,
): Promise<ReminderSettings> {
  const member = await tripsIn(userId, input.mutedTripIds)
  const doc: Omit<ReminderSettingsDoc, '_id'> = {
    beforeItem: input.beforeItem,
    morningSummary: input.morningSummary,
    leaveBy: input.leaveBy,
    leadMinutes: input.leadMinutes,
    flightLeadMinutes: input.flightLeadMinutes,
    morningTime: input.morningTime,
    mutedTripIds: input.mutedTripIds.filter((id) => member.has(id)),
    updatedAt: nowIso(),
  }
  await reminderSettings.updateOne({ _id: userId }, { $set: doc }, { upsert: true })
  return toSettings({ _id: userId, ...doc })
}

/**
 * Mutes or unmutes one trip with a single array update, so a stale cache on
 * another device can never overwrite other settings (AC-11). Muting needs
 * membership (404 otherwise, so a non member learns nothing); unmuting always works.
 */
export async function setMuted(userId: string, tripId: string, muted: boolean): Promise<ReminderSettings> {
  if (!muted) {
    await reminderSettings.updateOne(
      { _id: userId },
      { $pull: { mutedTripIds: tripId }, $set: { updatedAt: nowIso() } },
    )
    return getSettings(userId)
  }
  if (!(await tripsIn(userId, [tripId])).has(tripId)) throw new ApiError('not_found', TRIP_NOT_FOUND)
  const current = await getSettings(userId)
  if (current.mutedTripIds.includes(tripId)) return current
  if (current.mutedTripIds.length >= MAX_MUTED_TRIPS) {
    throw new ApiError('conflict', `You can mute up to ${MAX_MUTED_TRIPS} trips`)
  }
  const d = defaultReminderSettings()
  await reminderSettings.updateOne(
    { _id: userId },
    {
      $addToSet: { mutedTripIds: tripId },
      $set: { updatedAt: nowIso() },
      $setOnInsert: {
        beforeItem: d.beforeItem,
        morningSummary: d.morningSummary,
        leaveBy: d.leaveBy,
        leadMinutes: d.leadMinutes,
        flightLeadMinutes: d.flightLeadMinutes,
        morningTime: d.morningTime,
      },
    },
    { upsert: true },
  )
  return getSettings(userId)
}

/** Removes a trip from one person's muted list (they left or were removed). */
export async function unmuteForLeaver(userId: string, tripId: string): Promise<void> {
  await reminderSettings.updateOne({ _id: userId }, { $pull: { mutedTripIds: tripId } })
}
