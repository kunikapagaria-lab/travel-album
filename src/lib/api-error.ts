import type { ApiErrorCode } from '../../shared/errors.js'

/** Thrown for any non 2xx API response, so TanStack Query sees the failure. */
export class ApiRequestError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly fields?: Record<string, string>

  constructor(status: number, code: ApiErrorCode, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}
