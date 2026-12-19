import { Hono, type Context } from 'hono'
import {
  createCategoryInput,
  createItemInput,
  dayDetailsInput,
  moveItemInput,
  patchItemInput,
  setDoneInput,
} from '../../shared/schema/index.js'
import { day } from '../../shared/primitives.js'
import { ApiError } from '../errors.js'
import type { AppEnv } from '../guard.js'
import {
  addCategory,
  createItem,
  deleteItem,
  listItems,
  moveItem,
  patchItem,
  setDayDetails,
  setItemDone,
} from '../items/items.js'
import { viewOf } from '../trips/trips.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The itinerary routes under /api/trips/:id (spec 0006). Each one checks
 * membership on the server first (AC-13).
 */
export const planRoutes = new Hono<AppEnv>()
  .get('/items', async (c) => c.json(await listItems(tripIdOf(c), currentUser(c).id)))
  .post('/items', jsonBody(createItemInput), async (c) => {
    const { item, created } = await createItem(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(item, created ? 201 : 200)
  })
  .patch('/items/:itemId', jsonBody(patchItemInput), async (c) =>
    c.json(await patchItem(tripIdOf(c), c.req.param('itemId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/items/:itemId', async (c) => {
    await deleteItem(tripIdOf(c), c.req.param('itemId'), currentUser(c).id)
    return c.body(null, 204)
  })
  .put('/items/:itemId/done', jsonBody(setDoneInput), async (c) =>
    c.json(await setItemDone(tripIdOf(c), c.req.param('itemId'), currentUser(c).id, c.req.valid('json'))),
  )
  .post('/items/:itemId/move', jsonBody(moveItemInput), async (c) =>
    c.json(await moveItem(tripIdOf(c), c.req.param('itemId'), currentUser(c).id, c.req.valid('json'))),
  )
  .put('/days/:day', jsonBody(dayDetailsInput), async (c) => {
    const parsed = day.safeParse(c.req.param('day'))
    if (!parsed.success) throw new ApiError('validation_error', 'That is not a day')
    const me = currentUser(c).id
    return c.json(await viewOf(await setDayDetails(tripIdOf(c), parsed.data, me, c.req.valid('json')), me))
  })
  .post('/categories', jsonBody(createCategoryInput), async (c) => {
    const me = currentUser(c).id
    return c.json(await viewOf(await addCategory(tripIdOf(c), me, c.req.valid('json')), me))
  })
