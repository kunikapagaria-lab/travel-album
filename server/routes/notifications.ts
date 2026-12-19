import { Hono } from 'hono'
import { markReadInput, readsQuery } from '../../shared/schema/index.js'
import { ApiError } from '../errors.js'
import type { AppEnv } from '../guard.js'
import { listReads, markRead } from '../notifications/reads.js'
import { currentUser, jsonBody } from '../validate.js'

/** Read records of reminders (spec 0012, AC-8, AC-9). */
export const notificationRoutes = new Hono<AppEnv>()
  .get('/reads', async (c) => {
    const parsed = readsQuery.safeParse({ since: c.req.query('since') })
    if (!parsed.success)
      throw new ApiError('validation_error', 'since must be a UTC ISO time', { since: 'since must be a UTC ISO time' })
    return c.json(await listReads(currentUser(c).id, parsed.data.since))
  })
  .post('/reads', jsonBody(markReadInput), async (c) => {
    await markRead(currentUser(c).id, c.req.valid('json'))
    return c.json({ ok: true as const })
  })
