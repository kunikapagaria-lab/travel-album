import { Hono } from 'hono'
import { readItineraryInput } from '../../shared/itinerary-read.js'
import type { AppEnv } from '../guard.js'
import { readItinerary } from '../itinerary/read.js'
import { currentUser, jsonBody } from '../validate.js'

/** /api/itinerary (spec 0026). Needs a session, so strangers can't spend the reading quota. */
export const itineraryRoutes = new Hono<AppEnv>().post('/read', jsonBody(readItineraryInput), async (c) => {
  const user = currentUser(c)
  return c.json(await readItinerary(user.id, c.req.valid('json')))
})
