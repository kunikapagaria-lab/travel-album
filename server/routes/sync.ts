import { Hono } from 'hono'
import { syncInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import { syncTrips } from '../sync/sync.js'
import { currentUser, jsonBody } from '../validate.js'

/** POST /api/sync (spec 0011): the phone's one refresh path. Needs a session; 401 otherwise (AC-4). */
export const syncRoutes = new Hono<AppEnv>().post('/', jsonBody(syncInput), async (c) =>
  c.json(await syncTrips(currentUser(c).id, c.req.valid('json'))),
)
