import { z } from 'zod'

/** Error codes the API can return. Add new codes here as features need them. */
export const apiErrorCode = z.enum([
  'validation_error',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  /** Album photo sync (spec 0022): the account's 3 GB is used up. Answers 409. */
  'photo_quota',
  /** Album photo sync (spec 0022): the same photo is already held. Answers 409 with the record. */
  'duplicate',
  /** Itinerary reading (spec 0026): a daily limit is used up, here or at the reader. Answers 429. */
  'rate_limited',
  /** Itinerary reading (spec 0026): the reader is not set up or could not be reached. Answers 503. */
  'unavailable',
  'internal_error',
])
export type ApiErrorCode = z.infer<typeof apiErrorCode>

/** The one error body every API failure returns. */
export const apiErrorBody = z.object({
  error: z.object({
    code: apiErrorCode,
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
})
export type ApiErrorBody = z.infer<typeof apiErrorBody>

/** The 404 message when the trip itself is gone, so a phone can tell it from a deleted record (spec 0011, AC-10). */
export const TRIP_NOT_FOUND = 'Trip not found'

/** The 404 message when a booking is gone, so a file waiting to upload knows to give up (spec 0029). */
export const BOOKING_NOT_FOUND = 'Someone deleted this booking'

/** The 409 message when a file's id is already recorded, so an upload whose answer was lost can just confirm it (spec 0029). */
export const FILE_ID_TAKEN = 'That file ID is already taken'
