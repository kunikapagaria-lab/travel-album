import { Hono } from 'hono'
import { auth } from './auth.js'
import { isClosedError, reviveDb } from './db.js'
import { errorResponse, handleError } from './errors.js'
import { configRoutes } from './routes/config.js'
import { healthRoutes } from './routes/health.js'
import { inviteRoutes } from './routes/invites.js'
import { itineraryRoutes } from './routes/itinerary.js'
import { notificationRoutes } from './routes/notifications.js'
import { photoRoutes } from './routes/photos.js'
import { placePhotoRoutes } from './routes/place-photos.js'
import { publicRoutes } from './routes/public.js'
import { reminderSettingsRoutes } from './routes/reminder-settings.js'
import { syncRoutes } from './routes/sync.js'
import { tripRoutes } from './routes/trips.js'
import { sessionGuard, type AppEnv } from './session.js'

/**
 * The whole API. Same origin only (/api/...), no CORS.
 * Attach routes with chained .route(...) calls so the RPC types infer.
 * Every route needs a session except the public ones listed in server/session.ts.
 */
const app = new Hono<AppEnv>()
  .basePath('/api')
  // Before anything reads the database: bring back a connection the driver gave up on (see server/db.ts).
  .use(async (_c, next) => {
    await reviveDb().catch(() => undefined)
    await next()
  })
  .use(sessionGuard)
  .on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))
  .route('/health', healthRoutes)
  .route('/config', configRoutes)
  .route('/trips', tripRoutes)
  .route('/itinerary', itineraryRoutes)
  .route('/sync', syncRoutes)
  .route('/invites', inviteRoutes)
  .route('/place-photos', placePhotoRoutes)
  .route('/photos', photoRoutes)
  .route('/reminder-settings', reminderSettingsRoutes)
  .route('/notifications', notificationRoutes)
  .route('/public', publicRoutes)

app.notFound((c) => errorResponse(c, 'not_found', `No route for ${c.req.method} ${c.req.path}`))
app.onError(async (err, c) => {
  // A request that hit a closed connection fails once, and the next one finds it repaired.
  if (isClosedError(err)) await reviveDb(true).catch(() => undefined)
  return handleError(err, c)
})

export type AppType = typeof app
export default app
