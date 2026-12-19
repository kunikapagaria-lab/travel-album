import { Hono, type Context } from 'hono'
import {
  confirmUploadInput,
  createBookingInput,
  patchBookingInput,
  uploadRequestInput,
} from '../../shared/schema/index.js'
import { confirmUpload, deleteAttachment, downloadUrl, requestUpload } from '../bookings/attachments.js'
import { createBooking, deleteBooking, listBookings, patchBooking } from '../bookings/bookings.js'
import type { AppEnv } from '../guard.js'
import { bestEffort } from '../storage/index.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The bookings and ticket file routes under /api/trips/:id (spec 0007). Each
 * one checks membership on the server first (AC-13); links are signed only after.
 */
export const bookingRoutes = new Hono<AppEnv>()
  .get('/bookings', async (c) => c.json(await listBookings(tripIdOf(c), currentUser(c).id)))
  .post('/bookings', jsonBody(createBookingInput), async (c) => {
    const { booking, created } = await createBooking(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(booking, created ? 201 : 200)
  })
  .patch('/bookings/:bookingId', jsonBody(patchBookingInput), async (c) =>
    c.json(await patchBooking(tripIdOf(c), c.req.param('bookingId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/bookings/:bookingId', async (c) => {
    const bookingId = c.req.param('bookingId')
    const { r2Keys } = await deleteBooking(tripIdOf(c), bookingId, currentUser(c).id)
    // Records are gone; the stored files follow best effort (AC-10).
    if (r2Keys.length) await bestEffort(`booking ${bookingId}`, (s) => s.deleteObjects(r2Keys))
    return c.body(null, 204)
  })
  .post('/bookings/:bookingId/attachments/upload', jsonBody(uploadRequestInput), async (c) =>
    c.json(await requestUpload(tripIdOf(c), c.req.param('bookingId'), currentUser(c).id, c.req.valid('json'))),
  )
  .post('/bookings/:bookingId/attachments/:attachmentId/confirm', jsonBody(confirmUploadInput), async (c) => {
    const { attachment, created } = await confirmUpload(
      tripIdOf(c),
      c.req.param('bookingId'),
      c.req.param('attachmentId'),
      currentUser(c).id,
      c.req.valid('json'),
    )
    return c.json(attachment, created ? 201 : 200)
  })
  .get('/attachments/:attachmentId/url', async (c) =>
    c.json({ url: await downloadUrl(tripIdOf(c), c.req.param('attachmentId'), currentUser(c).id) }),
  )
  .delete('/attachments/:attachmentId', async (c) => {
    await deleteAttachment(tripIdOf(c), c.req.param('attachmentId'), currentUser(c).id)
    return c.body(null, 204)
  })
