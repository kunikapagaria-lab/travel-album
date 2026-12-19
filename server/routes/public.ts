import { Hono } from 'hono'
import type { AppEnv } from '../guard.js'
import { getPublicShare } from '../share/share.js'

/**
 * /api/public (spec 0024): no sign in. It reads one stored copy by its address and
 * nothing else. A short cache keeps repeat opens off the database, and search
 * engines are asked not to list it (AC-15, AC-16).
 */
export const publicRoutes = new Hono<AppEnv>().get('/itinerary/:slug', async (c) => {
  const share = await getPublicShare(c.req.param('slug'))
  c.header('Cache-Control', 'public, max-age=60')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.json(share)
})
