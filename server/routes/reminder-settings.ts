import { Hono } from 'hono'
import { mutedInput, reminderSettingsInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import { getSettings, putSettings, setMuted } from '../reminders/settings.js'
import { currentUser, jsonBody } from '../validate.js'

/** Reminder settings (spec 0012, AC-10, AC-11). Always your own, never an id from the request. */
export const reminderSettingsRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json(await getSettings(currentUser(c).id)))
  .put('/', jsonBody(reminderSettingsInput), async (c) =>
    c.json(await putSettings(currentUser(c).id, c.req.valid('json'))),
  )
  .put('/muted/:tripId', jsonBody(mutedInput), async (c) =>
    c.json(await setMuted(currentUser(c).id, c.req.param('tripId'), c.req.valid('json').muted)),
  )
