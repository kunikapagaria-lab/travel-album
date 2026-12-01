import { Hono, type Context } from 'hono'
import { createContactInput, patchContactInput } from '../../shared/schema/index.js'
import { createContact, deleteContact, listContacts, patchContact } from '../contacts/contacts.js'
import type { AppEnv } from '../guard.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The contacts routes under /api/trips/:id (spec 0009). Each one checks
 * membership on the server first (AC-14).
 */
export const contactRoutes = new Hono<AppEnv>()
  .get('/contacts', async (c) => c.json(await listContacts(tripIdOf(c), currentUser(c).id)))
  .post('/contacts', jsonBody(createContactInput), async (c) => {
    const { contact, created } = await createContact(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(contact, created ? 201 : 200)
  })
  .patch('/contacts/:contactId', jsonBody(patchContactInput), async (c) =>
    c.json(await patchContact(tripIdOf(c), c.req.param('contactId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/contacts/:contactId', async (c) => {
    await deleteContact(tripIdOf(c), c.req.param('contactId'), currentUser(c).id)
    return c.body(null, 204)
  })
