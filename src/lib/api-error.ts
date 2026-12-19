import type { ApiErrorCode } from '../../shared/errors.js'

/** Thrown for any non 2xx API response, so TanStack Query sees the failure. */
export class ApiRequestError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly fields?: Record<string, string>
  /** The whole error body, for answers that carry more than the error (a duplicate photo returns its record). */
  readonly body?: unknown

  constructor(status: number, code: ApiErrorCode, message: string, fields?: Record<string, string>, body?: unknown) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.fields = fields
    this.body = body
  }
}
