import { createMiddleware } from 'hono/factory'
import { ApiError } from './errors.js'

/** The signed in person, as routes see it (spec 0004). */
export interface SessionUser {
  id: string
  name: string
  email: string
  image: string | null
}

export type AppEnv = { Variables: { user: SessionUser | null } }

/** Paths that answer without a session (AC-15). Everything else under /api needs one. */
export const PUBLIC_PATHS = ['/api/health', '/api/config']
/** /api/public/ answers anyone: the shared itinerary page (spec 0024). */
const PUBLIC_PREFIXES = ['/api/auth/', '/api/public/']

export function isPublicPath(path: string): boolean {
  return PUBLIC_PATHS.includes(path) || PUBLIC_PREFIXES.some((p) => path.startsWith(p))
}

/**
 * Paths that answer signed out but read the session when a cookie is present
 * (spec 0005): the invite preview. They never answer 401.
 */
const OPTIONAL_SESSION: readonly { method: string; pattern: RegExp }[] = [
  { method: 'GET', pattern: /^\/api\/invites\/[^/]+$/ },
]

export function isOptionalSessionPath(method: string, path: string): boolean {
  return OPTIONAL_SESSION.some((r) => r.method === method && r.pattern.test(path))
}

/** Answers 401 unless a session user is on the context. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) throw new ApiError('unauthorized', 'Sign in first')
  await next()
})
