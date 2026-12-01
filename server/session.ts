import { createMiddleware } from 'hono/factory'
import { auth } from './auth.js'
import { isOptionalSessionPath, isPublicPath, requireUser, type AppEnv } from './guard.js'

export { isOptionalSessionPath, isPublicPath, requireUser, type AppEnv, type SessionUser } from './guard.js'

/**
 * Puts the session user (or null) on the context for every non public route,
 * then requires it (AC-15). Public paths skip the session read entirely;
 * optional session paths read it only when a cookie is sent, and never require it.
 */
export const sessionGuard = createMiddleware<AppEnv>(async (c, next) => {
  c.set('user', null)
  if (isPublicPath(c.req.path)) return next()
  const optional = isOptionalSessionPath(c.req.method, c.req.path)
  if (optional && !c.req.header('cookie')) return next()

  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (session) {
    const { id, name, email, image } = session.user
    c.set('user', { id, name, email, image: image ?? null })
  }
  return optional ? next() : requireUser(c, next)
})
