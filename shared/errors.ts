import { z } from 'zod'

/** Error codes the API can return. Add new codes here as features need them. */
export const apiErrorCode = z.enum([
  'validation_error',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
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
