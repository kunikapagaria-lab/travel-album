import { zValidator } from '@hono/zod-validator'
import type { Context } from 'hono'
import type { ZodType } from 'zod'
import { ApiError } from './errors.js'
import type { AppEnv, SessionUser } from './guard.js'

/**
 * Validates a JSON body with a shared schema. A failure answers the standard
 * 400 body, with one message per field in `fields`.
 */
export function jsonBody<T extends ZodType>(schema: T) {
  return zValidator('json', schema, (result) => {
    if (result.success) return
    const fields: Record<string, string> = {}
    for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message
    throw new ApiError('validation_error', result.error.issues[0]?.message ?? 'Invalid request', fields)
  })
}

/** The signed in person on a guarded route. */
export function currentUser(c: Context<AppEnv>): SessionUser {
  const user = c.get('user')
  if (!user) throw new ApiError('unauthorized', 'Sign in first')
  return user
}
