import { Hono, type Context } from 'hono'
import { putShareInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import { getShare, publishShare, saveShare, unpublishShare } from '../share/share.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The owner's share routes under /api/trips/:id (spec 0024). Each one checks on
 * the server that the caller is the trip owner (AC-7).
 */
export const shareRoutes = new Hono<AppEnv>()
  .get('/share', async (c) => c.json(await getShare(tripIdOf(c), currentUser(c).id)))
  .put('/share', jsonBody(putShareInput), async (c) =>
    c.json(await saveShare(tripIdOf(c), currentUser(c).id, c.req.valid('json'))),
  )
  .post('/share/publish', async (c) => c.json(await publishShare(tripIdOf(c), currentUser(c).id)))
  .delete('/share/publish', async (c) => c.json(await unpublishShare(tripIdOf(c), currentUser(c).id)))
