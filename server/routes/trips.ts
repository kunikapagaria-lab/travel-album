import { Hono } from 'hono'
import { createTripInput, handOverInput, patchTripInput, setStageInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import { handOverOwnership, leaveTrip, requireTripMember } from '../membership.js'
import {
  createTrip,
  deleteTrip,
  listTripCards,
  patchTrip,
  removeFromTrip,
  resetInvite,
  setStage,
  viewOf,
} from '../trips/trips.js'
import { currentUser, jsonBody } from '../validate.js'
import { bookingRoutes } from './bookings.js'
import { contactRoutes } from './contacts.js'
import { moneyRoutes } from './money.js'
import { packingRoutes } from './packing.js'
import { todoRoutes } from './todos.js'
import { planRoutes } from './plan.js'
import { shareRoutes } from './share.js'

/**
 * /api/trips (spec 0005). Every route below checks membership on the server
 * (AC-15): non members get 403, missing trips 404, owner only actions 403 for editors.
 */
export const tripRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await listTripCards(currentUser(c).id)))
  .post('/', jsonBody(createTripInput), async (c) => {
    const me = currentUser(c).id
    const { trip, created, coverPhotoDropped } = await createTrip(me, c.req.valid('json'))
    const view = await viewOf(trip, me)
    return c.json(coverPhotoDropped ? { ...view, coverPhotoDropped: true as const } : view, created ? 201 : 200)
  })
  .get('/:id', async (c) => {
    const me = currentUser(c).id
    return c.json(await viewOf(await requireTripMember(me, c.req.param('id')), me))
  })
  .patch('/:id', jsonBody(patchTripInput), async (c) => {
    const me = currentUser(c).id
    return c.json(await viewOf(await patchTrip(c.req.param('id'), me, c.req.valid('json')), me))
  })
  .put('/:id/stage', jsonBody(setStageInput), async (c) => {
    const me = currentUser(c).id
    return c.json(await viewOf(await setStage(c.req.param('id'), me, c.req.valid('json')), me))
  })
  .delete('/:id', async (c) => {
    await deleteTrip(c.req.param('id'), currentUser(c).id)
    return c.body(null, 204)
  })
  .post('/:id/invite/reset', async (c) => {
    return c.json({ inviteToken: await resetInvite(c.req.param('id'), currentUser(c).id) })
  })
  .delete('/:id/members/:userId', async (c) => {
    const me = currentUser(c).id
    return c.json(await viewOf(await removeFromTrip(c.req.param('id'), me, c.req.param('userId')), me))
  })
  .post('/:id/leave', async (c) => {
    await leaveTrip(c.req.param('id'), currentUser(c).id)
    return c.body(null, 204)
  })
  .post('/:id/owner', jsonBody(handOverInput), async (c) => {
    const me = currentUser(c).id
    const tripId = c.req.param('id')
    await handOverOwnership(tripId, me, c.req.valid('json').userId)
    return c.json(await viewOf(await requireTripMember(me, tripId), me))
  })
  // The itinerary: items, day details and categories (spec 0006).
  .route('/:id', planRoutes)
  // Bookings and tickets (spec 0007).
  .route('/:id', bookingRoutes)
  // Trip contacts (spec 0009).
  .route('/:id', contactRoutes)
  .route('/:id', packingRoutes)
  .route('/:id', todoRoutes)
  .route('/:id', moneyRoutes)
  // The shared itinerary, owner only (spec 0024).
  .route('/:id', shareRoutes)
