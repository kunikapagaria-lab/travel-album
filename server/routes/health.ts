import { Hono } from 'hono'
import type { HealthResponse } from '../../shared/health.js'
import { pingDb } from '../db.js'

export const healthRoutes = new Hono().get('/', async (c) => {
  const dbUp = await pingDb()
  const body: HealthResponse = {
    ok: dbUp,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
    db: dbUp ? 'up' : 'down',
    time: new Date().toISOString(),
  }
  return c.json(body, dbUp ? 200 : 503)
})
