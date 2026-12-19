import { Hono, type Context } from 'hono'
import {
  bulkPackingInput,
  createPackingInput,
  patchPackingInput,
  untickPackingInput,
} from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import {
  createPacking,
  createPackingBulk,
  deletePacking,
  listPacking,
  patchPacking,
  untickPacking,
} from '../packing/packing.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The packing routes under /api/trips/:id (spec 0013). Each one checks
 * membership on the server first (AC-14). The two fixed paths come before
 * `/packing/:itemId` so they are never read as an item id.
 */
export const packingRoutes = new Hono<AppEnv>()
  .get('/packing', async (c) => c.json(await listPacking(tripIdOf(c), currentUser(c).id)))
  .post('/packing', jsonBody(createPackingInput), async (c) => {
    const { item, created } = await createPacking(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(item, created ? 201 : 200)
  })
  .post('/packing/bulk', jsonBody(bulkPackingInput), async (c) =>
    c.json(await createPackingBulk(tripIdOf(c), currentUser(c).id, c.req.valid('json')), 201),
  )
  .post('/packing/untick', jsonBody(untickPackingInput), async (c) =>
    c.json(await untickPacking(tripIdOf(c), currentUser(c).id, c.req.valid('json').list)),
  )
  .patch('/packing/:itemId', jsonBody(patchPackingInput), async (c) =>
    c.json(await patchPacking(tripIdOf(c), c.req.param('itemId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/packing/:itemId', async (c) => {
    await deletePacking(tripIdOf(c), c.req.param('itemId'), currentUser(c).id)
    return c.body(null, 204)
  })
