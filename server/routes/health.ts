import { Hono } from 'hono'
import type { HealthResponse } from '../../shared/health.js'
import { pingDb } from '../db.js'

export const healthRoutes = new Hono().get('/', async (c) => {
  const ping = await pingDb()
  const dbUp = ping.up
  const body: HealthResponse = {
    ok: dbUp,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
    db: dbUp ? 'up' : 'down',
    ...(ping.up ? {} : { reason: ping.reason }),
    time: new Date().toISOString(),
  }
  return c.json(body, dbUp ? 200 : 503)
})
