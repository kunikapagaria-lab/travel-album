/**
 * Route checks for spec 0007 (AC-1, AC-4 to AC-10, AC-12 to AC-15). Runs the
 * real bookings and file routes against a THROWAWAY database on your Atlas
 * cluster (travel_album_check_<random>) and drops it at the end. Sign in is
 * stood in for by an `x-test-user` header. File storage is the in memory
 * fake, so no bucket is touched. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:bookings
 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { ObjectId } from 'mongodb'
import { v7 as uuidv7 } from 'uuid'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}
process.env.MONGODB_DB = `travel_album_check_${randomBytes(4).toString('hex')}`

const { db, mongoClient } = await import('../server/db.js')
const { ensureIndexes } = await import('../server/indexes.js')
const { attachments, bookings, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { inviteRoutes } = await import('../server/routes/invites.js')
const { makeBooking, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
const { istMoment } = await import('../shared/time.js')
const { attachmentKey, tripPrefix } = await import('../shared/schema/index.js')
const { useStorage: setStorage } = await import('../server/storage/index.js')
const { createMemoryStorage } = await import('../server/storage/memory.js')
const files = createMemoryStorage()
setStorage(files)
type AppEnv = import('../server/guard.js').AppEnv
type TripView = import('../shared/schema/index.js').TripView
type BookingView = import('../shared/schema/index.js').BookingView

const NAMES: Record<string, string> = { [OWNER]: 'Asha', [EDITOR]: 'Ravi', [STRANGER]: 'Meera' }

const app = new Hono<AppEnv>()
  .basePath('/api')
  .use(async (c, next) => {
    const id = c.req.header('x-test-user')
    c.set('user', id ? { id, name: NAMES[id] ?? 'Someone', email: `${id}@example.com`, image: null } : null)
    await next()
  })
  .route('/trips', tripRoutes)
  .route('/invites', inviteRoutes)
app.onError(handleError)

async function call(user: string | null, method: string, path: string, body?: unknown) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

let passed = 0
async function check(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ok  ${name}`)
}

console.log(`Using throwaway database ${db.databaseName}`)
try {
  await ensureIndexes(db)
  await users.insertMany(
    [OWNER, EDITOR, STRANGER].map((id) => ({
      _id: new ObjectId(id),
      name: NAMES[id],
      email: `${NAMES[id]}@example.com`,
    })),
  )

  const newTrip = async (user: string, name: string) =>
    (
      await call(user, 'POST', '/trips', {
        id: uuidv7(),
        name,
        destinations: [],
        startDay: '2026-12-20',
        endDay: '2026-12-24',
        cover: 'lagoon',
      })
    ).body as TripView
  const trip = await newTrip(OWNER, 'Goa')
  await call(EDITOR, 'POST', `/invites/${trip.inviteToken}/join`)
  const base = `/trips/${trip.id}`
  const list = async (user = OWNER) => (await call(user, 'GET', `${base}/bookings`)).body as BookingView[]

  const flight = {
    id: uuidv7(),
    type: 'flight',
    title: 'BLR to GOI',
    reference: 'X7K2PQ',
    startDay: '2026-12-20',
    startTime: '06:30',
    endTime: '07:45',
    from: { name: 'Bengaluru' },
    to: { name: 'Goa' },
    seat: '14C',
    details: { airline: 'IndiGo', fromTerminal: 'T1', gate: '' },
  }

  await check(
    'AC-3 an editor adds a flight; times are India time; empty details are not stored; everyone travels',
    async () => {
      const r = await call(EDITOR, 'POST', `${base}/bookings`, flight)
      assert.equal(r.status, 201)
      assert.equal(r.body.startAt, istMoment('2026-12-20', '06:30'))
      assert.equal(r.body.endTime, '07:45')
      assert.deepEqual(r.body.details, { airline: 'IndiGo', fromTerminal: 'T1' })
      assert.deepEqual(r.body.travellerIds, [OWNER, EDITOR])
      assert.deepEqual(r.body.attachments, [])
      assert.equal(r.body.createdBy, EDITOR)
    },
  )

  await check('AC-4 a booking may start outside the trip; a bad span is 400 with the field named', async () => {
    const r = await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'train',
      title: 'Home',
      startDay: '2026-12-27',
    })
    assert.equal(r.status, 201)
    const bad = await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'bus',
      title: 'X',
      startDay: '2026-12-21',
      startTime: '10:00',
      endTime: '09:00',
    })
    assert.equal(bad.status, 400)
    assert.ok(bad.body.error.fields.endTime)
  })

  await check('AC-5 travellers keep only current members, never empty', async () => {
    const r = await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'event',
      title: 'Gig',
      startDay: '2026-12-22',
      travellerIds: [STRANGER],
    })
    assert.deepEqual(r.body.travellerIds, [OWNER, EDITOR])
    const empty = await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'event',
      title: 'Gig',
      startDay: '2026-12-22',
      travellerIds: [],
    })
    assert.equal(empty.status, 400)
  })

  await check(
    'AC-14 the same create again returns the booking once with 200; an id from another trip is 409',
    async () => {
      const [x, y] = await Promise.all([
        call(OWNER, 'POST', `${base}/bookings`, flight),
        call(OWNER, 'POST', `${base}/bookings`, flight),
      ])
      assert.deepEqual([x.status, y.status], [200, 200])
      assert.equal(x.body.title, 'BLR to GOI')
      assert.equal(await bookings.countDocuments({ _id: flight.id }), 1)
      const other = await newTrip(STRANGER, 'Other')
      assert.equal((await call(STRANGER, 'POST', `/trips/${other.id}/bookings`, flight)).status, 409)
    },
  )

  await check(
    'AC-6 an edit changes only what is sent; moving the day keeps the clock times; the type never changes',
    async () => {
      const r = await call(OWNER, 'PATCH', `${base}/bookings/${flight.id}`, { startDay: '2026-12-21', type: 'hotel' })
      assert.equal(r.status, 200)
      assert.equal(r.body.type, 'flight')
      assert.equal(r.body.startAt, istMoment('2026-12-21', '06:30'))
      assert.equal(r.body.endAt, istMoment('2026-12-21', '07:45'))
      const stored = (await bookings.findOne({ _id: flight.id }))!
      assert.equal(stored.reference, 'X7K2PQ')
      assert.equal(stored.updatedBy, OWNER)
      const badDetails = await call(OWNER, 'PATCH', `${base}/bookings/${flight.id}`, {
        details: { gate: 'x'.repeat(61) },
      })
      assert.equal(badDetails.status, 400)
    },
  )

  await check('AC-1 the list returns every booking with its files', async () => {
    const t = (await trips.findOne({ _id: trip.id }))!
    const fileId = uuidv7()
    await attachments.insertOne({
      _id: fileId,
      tripId: trip.id,
      parent: { kind: 'booking', id: flight.id },
      r2Key: attachmentKey(trip.id, fileId),
      fileName: 'boarding pass.pdf',
      contentType: 'application/pdf',
      size: 2048,
      createdAt: new Date().toISOString(),
      createdBy: OWNER,
    })
    const got = (await list(EDITOR)).find((b) => b.id === flight.id)!
    assert.equal(got.attachments.length, 1)
    assert.equal(got.attachments[0]!.fileName, 'boarding pass.pdf')
    assert.equal('r2Key' in got.attachments[0]!, false)
    assert.ok(t)
  })

  await check('AC-12 a booking price locks the trip currency', async () => {
    assert.equal((await call(OWNER, 'PATCH', base, { currency: 'USD' })).status, 200)
    await call(OWNER, 'PATCH', `${base}/bookings/${flight.id}`, { price: '4500' })
    assert.equal((await bookings.findOne({ _id: flight.id }))!.price, '4500.00')
    const r = await call(OWNER, 'PATCH', base, { currency: 'EUR' })
    assert.equal(r.status, 409)
    assert.ok(r.body.error.fields.currency)
  })

  await check('AC-13 a non member gets 403, a missing trip 404, a booking from another trip 404', async () => {
    assert.equal((await call(STRANGER, 'GET', `${base}/bookings`)).status, 403)
    assert.equal((await call(STRANGER, 'POST', `${base}/bookings`, { ...flight, id: uuidv7() })).status, 403)
    assert.equal((await call(STRANGER, 'PATCH', `${base}/bookings/${flight.id}`, { seat: '1A' })).status, 403)
    assert.equal((await call(STRANGER, 'DELETE', `${base}/bookings/${flight.id}`)).status, 403)
    assert.equal((await call(OWNER, 'GET', `/trips/${uuidv7()}/bookings`)).status, 404)
    const other = await newTrip(STRANGER, 'Elsewhere')
    const theirs = (
      await call(STRANGER, 'POST', `/trips/${other.id}/bookings`, {
        id: uuidv7(),
        type: 'other',
        title: 'Ferry',
        startDay: '2026-12-20',
      })
    ).body as BookingView
    assert.equal((await call(OWNER, 'PATCH', `${base}/bookings/${theirs.id}`, { seat: '1A' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/bookings/${theirs.id}`)).status, 404)
  })

  const hotel = (
    await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'hotel',
      title: 'Beach stay',
      startDay: '2026-12-20',
      endDay: '2026-12-23',
    })
  ).body as BookingView
  const pdf = { fileName: 'Voucher "Goa".pdf', contentType: 'application/pdf', size: 4096 }
  const filesBase = `${base}/bookings/${hotel.id}/attachments`
  const upload = async (user: string, meta = pdf, bookingBase = filesBase) => {
    const id = uuidv7()
    const link = await call(user, 'POST', `${bookingBase}/upload`, { id, ...meta })
    return { id, link }
  }

  await check('AC-7 a wrong type or a file over 10 MB gets no upload link', async () => {
    assert.equal((await upload(OWNER, { ...pdf, contentType: 'text/html' })).link.status, 400)
    assert.equal((await upload(OWNER, { ...pdf, size: 10 * 1024 * 1024 + 1 })).link.status, 400)
    assert.equal((await upload(OWNER, { ...pdf, size: 0 })).link.status, 400)
  })

  await check('AC-8 upload link, then confirm writes the record; confirm again gives the same record', async () => {
    const { id, link } = await upload(EDITOR)
    assert.equal(link.status, 200)
    assert.ok(String(link.body.url).includes(attachmentKey(trip.id, id)))
    assert.deepEqual(link.body.headers, { 'content-type': 'application/pdf' })
    assert.equal(await attachments.countDocuments({ _id: id }), 0, 'no record before confirm')
    files.put(attachmentKey(trip.id, id), pdf.size, pdf.contentType)
    const first = await call(EDITOR, 'POST', `${filesBase}/${id}/confirm`, pdf)
    assert.equal(first.status, 201)
    assert.equal(first.body.fileName, pdf.fileName)
    assert.equal('r2Key' in first.body, false)
    const again = await call(EDITOR, 'POST', `${filesBase}/${id}/confirm`, pdf)
    assert.equal(again.status, 200)
    assert.equal(again.body.id, id)
    assert.equal(await attachments.countDocuments({ _id: id }), 1)
    assert.equal((await list()).find((b) => b.id === hotel.id)!.attachments.length, 1)
  })

  await check('AC-8 confirm refuses a missing object, a different size and a different type', async () => {
    const missing = await upload(OWNER)
    assert.equal((await call(OWNER, 'POST', `${filesBase}/${missing.id}/confirm`, pdf)).status, 400)
    const wrongSize = await upload(OWNER)
    files.put(attachmentKey(trip.id, wrongSize.id), pdf.size + 1, pdf.contentType)
    assert.equal((await call(OWNER, 'POST', `${filesBase}/${wrongSize.id}/confirm`, pdf)).status, 400)
    const wrongType = await upload(OWNER)
    files.put(attachmentKey(trip.id, wrongType.id), pdf.size, 'image/png')
    assert.equal((await call(OWNER, 'POST', `${filesBase}/${wrongType.id}/confirm`, pdf)).status, 400)
    assert.equal(await attachments.countDocuments({ _id: { $in: [missing.id, wrongSize.id, wrongType.id] } }), 0)
  })

  await check('AC-9 a download link names the file inline; delete removes the record and the object', async () => {
    const { id } = await upload(OWNER)
    files.put(attachmentKey(trip.id, id), pdf.size, pdf.contentType)
    await call(OWNER, 'POST', `${filesBase}/${id}/confirm`, pdf)
    const r = await call(EDITOR, 'GET', `${base}/attachments/${id}/url`)
    assert.equal(r.status, 200)
    const disposition = new URL(r.body.url).searchParams.get('disposition')
    assert.equal(disposition, `inline; filename="Voucher _Goa_.pdf"; filename*=UTF-8''Voucher%20%22Goa%22.pdf`)
    assert.equal((await call(EDITOR, 'DELETE', `${base}/attachments/${id}`)).status, 204)
    assert.equal(await attachments.countDocuments({ _id: id }), 0)
    assert.equal(files.objects.has(attachmentKey(trip.id, id)), false)
    assert.equal((await call(EDITOR, 'DELETE', `${base}/attachments/${id}`)).status, 404)
    assert.equal((await call(EDITOR, 'GET', `${base}/attachments/${id}/url`)).status, 404)
  })

  await check('AC-13 file routes: a non member gets 403; a file or booking from another trip gets 404', async () => {
    const mine = (await attachments.findOne({ 'parent.id': hotel.id }))!
    assert.equal((await upload(STRANGER)).link.status, 403)
    assert.equal((await call(STRANGER, 'POST', `${filesBase}/${uuidv7()}/confirm`, pdf)).status, 403)
    assert.equal((await call(STRANGER, 'GET', `${base}/attachments/${mine._id}/url`)).status, 403)
    assert.equal((await call(STRANGER, 'DELETE', `${base}/attachments/${mine._id}`)).status, 403)
    const other = await newTrip(STRANGER, 'Their files')
    assert.equal((await call(STRANGER, 'GET', `/trips/${other.id}/attachments/${mine._id}/url`)).status, 404)
    assert.equal((await call(STRANGER, 'DELETE', `/trips/${other.id}/attachments/${mine._id}`)).status, 404)
    assert.equal((await upload(STRANGER, pdf, `/trips/${other.id}/bookings/${hotel.id}/attachments`)).link.status, 404)
    assert.equal((await upload(OWNER, pdf, `${base}/bookings/${uuidv7()}/attachments`)).link.status, 404)
  })

  await check('AC-15 without R2 set up, file routes say so (500) and booking routes still work', async () => {
    const saved = Object.fromEntries(
      Object.keys(process.env)
        .filter((k) => k.startsWith('R2_'))
        .map((k) => [k, process.env[k]]),
    )
    for (const k of Object.keys(saved)) delete process.env[k]
    setStorage(null)
    try {
      const r = await upload(OWNER)
      assert.equal(r.link.status, 500)
      assert.equal(r.link.body.error.message, "File storage isn't set up yet")
      assert.equal((await call(OWNER, 'GET', `${base}/bookings`)).status, 200)
    } finally {
      Object.assign(process.env, saved)
      setStorage(files)
    }
  })

  await check('AC-10 deleting a booking with files removes its records and its stored objects', async () => {
    const extra = (
      await call(OWNER, 'POST', `${base}/bookings`, {
        id: uuidv7(),
        type: 'bus',
        title: 'Night bus',
        startDay: '2026-12-21',
      })
    ).body as BookingView
    const extraBase = `${base}/bookings/${extra.id}/attachments`
    const keys: string[] = []
    for (let i = 0; i < 2; i++) {
      const { id } = await upload(OWNER, pdf, extraBase)
      keys.push(attachmentKey(trip.id, id))
      files.put(keys[i]!, pdf.size, pdf.contentType)
      assert.equal((await call(OWNER, 'POST', `${extraBase}/${id}/confirm`, pdf)).status, 201)
    }
    assert.equal((await call(OWNER, 'DELETE', `${base}/bookings/${extra.id}`)).status, 204)
    assert.equal(await attachments.countDocuments({ 'parent.id': extra.id }), 0)
    assert.ok(keys.every((k) => !files.objects.has(k)))
  })

  await check('AC-10 deleting a booking removes it and its file records together; again is 404 (AC-14)', async () => {
    assert.equal((await call(EDITOR, 'DELETE', `${base}/bookings/${flight.id}`)).status, 204)
    assert.equal(await bookings.countDocuments({ _id: flight.id }), 0)
    assert.equal(await attachments.countDocuments({ 'parent.id': flight.id }), 0)
    const again = await call(EDITOR, 'PATCH', `${base}/bookings/${flight.id}`, { seat: '2A' })
    assert.equal(again.status, 404)
    assert.equal(again.body.error.message, 'Someone deleted this booking')
    assert.equal((await call(EDITOR, 'DELETE', `${base}/bookings/${flight.id}`)).status, 404)
  })

  await check('AC-4 the 201st booking is refused with 409', async () => {
    const t = (await trips.findOne({ _id: trip.id }))!
    const now = await bookings.countDocuments({ tripId: trip.id })
    await bookings.insertMany(Array.from({ length: 200 - now }, () => makeBooking(t)))
    const r = await call(OWNER, 'POST', `${base}/bookings`, {
      id: uuidv7(),
      type: 'other',
      title: 'Too many',
      startDay: '2026-12-20',
    })
    assert.equal(r.status, 409)
  })

  await check(
    'AC-8 the 101st file is refused at the link and at confirm; AC-10 trip delete clears its prefix',
    async () => {
      const t2 = await newTrip(OWNER, 'Files galore')
      const b2 = (
        await call(OWNER, 'POST', `/trips/${t2.id}/bookings`, {
          id: uuidv7(),
          type: 'flight',
          title: 'Out',
          startDay: '2026-12-20',
        })
      ).body as BookingView
      const b2Base = `/trips/${t2.id}/bookings/${b2.id}/attachments`
      const late = await upload(OWNER, pdf, b2Base) // asked while there was still room
      assert.equal(late.link.status, 200)
      files.put(attachmentKey(t2.id, late.id), pdf.size, pdf.contentType)
      files.put(`${tripPrefix(t2.id)}orphan-never-confirmed`, 10, 'image/png')
      await attachments.insertMany(
        Array.from({ length: 100 }, () => {
          const id = uuidv7()
          files.put(attachmentKey(t2.id, id), 1, 'image/png')
          return {
            _id: id,
            tripId: t2.id,
            parent: { kind: 'booking' as const, id: b2.id },
            r2Key: attachmentKey(t2.id, id),
            fileName: 'x.png',
            contentType: 'image/png' as const,
            size: 1,
            createdAt: new Date().toISOString(),
            createdBy: OWNER,
          }
        }),
      )
      assert.equal((await upload(OWNER, pdf, b2Base)).link.status, 409)
      assert.equal((await call(OWNER, 'POST', `${b2Base}/${late.id}/confirm`, pdf)).status, 409)
      assert.equal((await call(OWNER, 'DELETE', `/trips/${t2.id}`)).status, 204)
      assert.equal([...files.objects.keys()].filter((k) => k.startsWith(tripPrefix(t2.id))).length, 0)
      assert.equal(await attachments.countDocuments({ tripId: t2.id }), 0)
    },
  )

  console.log(`All ${passed} booking route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
