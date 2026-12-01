import { ApiRequestError } from './api-error.js'

/**
 * How a change that waits for a signal is retried (spec 0011, AC-11). Pure,
 * so tests can check it without the app.
 */

/** A fetch that threw (no connection), as opposed to an answer from the server. */
export function isNetworkError(e: unknown): boolean {
  return !(e instanceof ApiRequestError)
}

/** Network failures retry forever and never use up a try; server errors get 3 tries. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isNetworkError(error)) return true
  return error instanceof ApiRequestError && error.status >= 500 && failureCount < 3
}

/** Doubling from 1 second, at most 30 seconds. */
export const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000)
