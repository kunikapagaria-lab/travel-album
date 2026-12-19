import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'
import { placeName } from '../../shared/schema/index.js'
import { ApiError } from '../errors.js'
import type { AppEnv } from '../guard.js'
import { searchPlacePhotos } from '../photos/place-photos.js'
import { currentUser } from '../validate.js'

/**
 * /api/place-photos (spec 0008). Needs a session (the guard answers 401
 * otherwise), so strangers can't spend the Unsplash quota.
 */
export const placePhotoRoutes = new Hono<AppEnv>().get(
  '/',
  zValidator('query', z.object({ place: placeName }), (result) => {
    if (!result.success)
      throw new ApiError('validation_error', 'Name a place to find photos for', { place: 'Required' })
  }),
  async (c) => {
    currentUser(c)
    return c.json(await searchPlacePhotos(c.req.valid('query').place))
  },
)
