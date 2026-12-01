import { Hono } from 'hono'
import { auth } from './auth.js'
import { errorResponse, handleError } from './errors.js'
import { configRoutes } from './routes/config.js'
import { healthRoutes } from './routes/health.js'
import { inviteRoutes } from './routes/invites.js'
import { notificationRoutes } from './routes/notifications.js'
import { placePhotoRoutes } from './routes/place-photos.js'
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
  .use(sessionGuard)
  .on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))
  .route('/health', healthRoutes)
  .route('/config', configRoutes)
  .route('/trips', tripRoutes)
  .route('/sync', syncRoutes)
  .route('/invites', inviteRoutes)
  .route('/place-photos', placePhotoRoutes)
  .route('/reminder-settings', reminderSettingsRoutes)
  .route('/notifications', notificationRoutes)

app.notFound((c) => errorResponse(c, 'not_found', `No route for ${c.req.method} ${c.req.path}`))
app.onError(handleError)

export type AppType = typeof app
export default app
