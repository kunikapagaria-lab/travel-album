import { Hono } from 'hono'
import type { AppEnv } from '../guard.js'
import { getInvitePreview, joinTrip } from '../trips/trips.js'
import { currentUser } from '../validate.js'

/**
 * /api/invites (spec 0005). The preview is public (the guard reads a session
 * only when a cookie is present); joining needs one.
 */
export const inviteRoutes = new Hono<AppEnv>()
  .get('/:token', async (c) => c.json(await getInvitePreview(c.req.param('token'), c.get('user')?.id ?? null)))
  .post('/:token/join', async (c) => c.json({ tripId: await joinTrip(currentUser(c).id, c.req.param('token')) }))
