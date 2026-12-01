import { hc } from 'hono/client'
import type { AppType } from '../../server/app'
import { apiErrorBody } from '../../shared/errors'
import { ApiRequestError } from './api-error'

export { ApiRequestError }

async function fetchOrThrow(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, { credentials: 'same-origin', ...init })
  if (res.ok) return res

  const parsed = apiErrorBody.safeParse(await res.json().catch(() => null))
  if (parsed.success) {
    const { code, message, fields } = parsed.data.error
    throw new ApiRequestError(res.status, code, message, fields)
  }
  throw new ApiRequestError(res.status, 'internal_error', `Request failed (${res.status})`)
}

/** Typed RPC client for the API (same origin, /api). Only types come from the server. */
export const api = hc<AppType>('/', { fetch: fetchOrThrow }).api
