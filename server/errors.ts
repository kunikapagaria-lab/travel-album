import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ApiErrorBody, ApiErrorCode } from '../shared/errors.js'

const statusFor: Record<ApiErrorCode, ContentfulStatusCode> = {
  validation_error: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  photo_quota: 409,
  duplicate: 409,
  rate_limited: 429,
  unavailable: 503,
  internal_error: 500,
}

/** Throw this from any route. The app error handler turns it into the shared error body. */
export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly fields?: Record<string, string>

  constructor(code: ApiErrorCode, message: string, fields?: Record<string, string>) {
    super(message)
    this.code = code
    this.fields = fields
  }
}

export function errorResponse(c: Context, code: ApiErrorCode, message: string, fields?: Record<string, string>) {
  const body: ApiErrorBody = { error: { code, message, ...(fields ? { fields } : {}) } }
  return c.json(body, statusFor[code])
}

function codeForStatus(status: number): ApiErrorCode {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  if (status < 500) return 'validation_error'
  return 'internal_error'
}

/** Hono onError handler: every failure leaves the API in the same shape. */
export function handleError(err: Error, c: Context) {
  if (err instanceof ApiError) return errorResponse(c, err.code, err.message, err.fields)
  if (err instanceof HTTPException) {
    return errorResponse(c, codeForStatus(err.status), err.message || 'Request failed')
  }
  console.error(
    JSON.stringify({ level: 'error', msg: 'unhandled', path: c.req.path, error: String(err), stack: err.stack }),
  )
  return errorResponse(c, 'internal_error', 'Something went wrong')
}
