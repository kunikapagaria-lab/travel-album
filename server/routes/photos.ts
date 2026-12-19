import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { createPhotoInput, patchPhotoInput, photoChangesQuery, photoUrlQuery } from '../../shared/schema/index.js'
import { confirmPhoto, createPhoto, deletePhoto, getUsage, listChanges, patchPhoto, photoUrl } from '../album/photos.js'
import { ApiError } from '../errors.js'
import type { AppEnv } from '../guard.js'
import { currentUser, jsonBody } from '../validate.js'

const query = <T extends Parameters<typeof zValidator>[1]>(schema: T) =>
  zValidator('query', schema, (result) => {
    if (!result.success) throw new ApiError('validation_error', result.error.issues[0]?.message ?? 'Invalid request')
  })

/**
 * Album photo sync under /api/photos (spec 0022). Signed in only, and every
 * handler passes the session user id down: nothing here looks at trips.
 */
export const photoRoutes = new Hono<AppEnv>()
  .get('/usage', async (c) => c.json(await getUsage(currentUser(c).id)))
  .get('/', query(photoChangesQuery), async (c) =>
    c.json(await listChanges(currentUser(c).id, c.req.valid('query').since)),
  )
  .post('/', jsonBody(createPhotoInput), async (c) => {
    const out = await createPhoto(currentUser(c).id, c.req.valid('json'))
    if (out.kind === 'duplicate') {
      return c.json(
        { error: { code: 'duplicate' as const, message: 'This photo is already in your album' }, photo: out.photo },
        409,
      )
    }
    return c.json(out.result, 201)
  })
  .post('/:id/confirm', async (c) => c.json(await confirmPhoto(currentUser(c).id, c.req.param('id'))))
  .get('/:id/url', query(photoUrlQuery), async (c) =>
    c.json(await photoUrl(currentUser(c).id, c.req.param('id'), c.req.valid('query').kind)),
  )
  .patch('/:id', jsonBody(patchPhotoInput), async (c) =>
    c.json(await patchPhoto(currentUser(c).id, c.req.param('id'), c.req.valid('json'))),
  )
  .delete('/:id', async (c) => {
    await deletePhoto(currentUser(c).id, c.req.param('id'))
    return c.body(null, 204)
  })
