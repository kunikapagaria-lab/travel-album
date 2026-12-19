/**
 * Route checks for spec 0011, milestone 3 (AC-13, AC-14, AC-15). Calls every
 * write route and asserts it bumps the trip revision exactly once, a refused
 * write bumps nothing, and POST /api/sync answers `changed` and `gone` by
 * revision. Runs against a THROWAWAY database on your Atlas cluster
 * (travel_album_check_<random>) and drops it at the end. Sign in is stood in
 * for by an `x-test-user` header; file storage is the in memory stand in.
 * Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:sync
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
const { trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { inviteRoutes } = await import('../server/routes/invites.js')
const { syncRoutes } = await import('../server/routes/sync.js')
// Renamed: it swaps storage, it is not a React hook.
const { useStorage: swapStorage } = await import('../server/storage/index.js')
const { createMemoryStorage } = await import('../server/storage/memory.js')
const { attachmentKey } = await import('../shared/schema/index.js')
const { OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv

const files = createMemoryStorage()
swapStorage(files)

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
  .route('/sync', syncRoutes)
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

const revOf = async (tripId: string) => (await trips.findOne({ _id: tripId }, { projection: { rev: 1 } }))?.rev ?? null

/** Runs one write and asserts the revision moved by exactly `by` (1 for a write, 0 for a refused one). */
async function bumps(tripId: string, write: () => Promise<{ status: number }>, status: number, by = 1) {
  const before = await revOf(tripId)
  const r = await write()
  assert.equal(r.status, status, `status ${r.status}, expected ${status}`)
  assert.equal(
    await revOf(tripId),
    (before ?? 0) + by,
    `rev moved from ${before} by ${(await revOf(tripId))! - before!}, expected ${by}`,
  )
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

  const tripId = uuidv7()
  const base = `/trips/${tripId}`
  let inviteToken = ''

  await check('AC-13 a new trip starts at rev 1', async () => {
    const r = await call(OWNER, 'POST', '/trips', {
      id: tripId,
      name: 'Goa',
      destinations: ['Goa'],
      startDay: '2026-12-20',
      endDay: '2026-12-24',
      cover: 'ocean',
    })
    assert.equal(r.status, 201)
    assert.equal(await revOf(tripId), 1)
    inviteToken = r.body.inviteToken
  })

  await check('AC-13 joining, handing over and taking ownership back bump once each', async () => {
    await bumps(tripId, () => call(EDITOR, 'POST', `/invites/${inviteToken}/join`), 200)
    await bumps(tripId, () => call(OWNER, 'POST', `${base}/owner`, { userId: EDITOR }), 200)
    await bumps(tripId, () => call(EDITOR, 'POST', `${base}/owner`, { userId: OWNER }), 200)
  })

  await check('AC-13 trip details, dates, stage, day details, categories and invite reset bump once each', async () => {
    await bumps(tripId, () => call(OWNER, 'PATCH', base, { name: 'Goa again' }), 200)
    await bumps(tripId, () => call(OWNER, 'PATCH', base, { endDay: '2026-12-25' }), 200)
    await bumps(tripId, () => call(OWNER, 'PATCH', base, { name: 'Goa trip', endDay: '2026-12-26' }), 200)
    await bumps(tripId, () => call(EDITOR, 'PUT', `${base}/stage`, { stageOverride: 'live' }), 200)
    await bumps(tripId, () => call(EDITOR, 'PUT', `${base}/days/2026-12-21`, { title: 'Beach day' }), 200)
    await bumps(tripId, () => call(EDITOR, 'PUT', `${base}/days/2026-12-21`, { title: '', note: '' }), 200)
    await bumps(
      tripId,
      () => call(EDITOR, 'POST', `${base}/categories`, { id: uuidv7(), name: 'Nightlife', icon: 'activity' }),
      200,
    )
    await bumps(tripId, () => call(OWNER, 'POST', `${base}/invite/reset`), 200)
  })

  const itemA = uuidv7()
  const itemB = uuidv7()
  await check(
    'AC-13 item create, edit, tick done, move and delete bump once each; a repeat create does not',
    async () => {
      await bumps(
        tripId,
        () => call(EDITOR, 'POST', `${base}/items`, { id: itemA, title: 'Fort walk', startDay: '2026-12-21' }),
        201,
      )
      await bumps(
        tripId,
        () => call(EDITOR, 'POST', `${base}/items`, { id: itemA, title: 'Fort walk', startDay: '2026-12-21' }),
        200,
        0,
      )
      await bumps(
        tripId,
        () => call(EDITOR, 'POST', `${base}/items`, { id: itemB, title: 'Lunch', startDay: '2026-12-21' }),
        201,
      )
      await bumps(tripId, () => call(OWNER, 'PATCH', `${base}/items/${itemA}`, { notes: 'Bring water' }), 200)
      await bumps(tripId, () => call(OWNER, 'PUT', `${base}/items/${itemA}/done`, { doneOverride: 'done' }), 200)
      await bumps(
        tripId,
        () => call(OWNER, 'POST', `${base}/items/${itemB}/move`, { beforeId: null, afterId: itemA }),
        200,
      )
      await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/items/${itemB}`), 204)
    },
  )

  await check('AC-13 a refused write does not bump: missing item, stranger, bad input', async () => {
    await bumps(tripId, () => call(OWNER, 'PATCH', `${base}/items/${itemB}`, { notes: 'gone' }), 404, 0)
    await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/items/${itemB}`), 404, 0)
    await bumps(tripId, () => call(STRANGER, 'PATCH', base, { name: 'Mine now' }), 403, 0)
    await bumps(tripId, () => call(OWNER, 'PUT', `${base}/days/2030-01-01`, { title: 'Nope' }), 400, 0)
  })

  const bookingId = uuidv7()
  const fileId = uuidv7()
  const pdf = { fileName: 'Voucher.pdf', contentType: 'application/pdf', size: 4096 }
  await check('AC-13 booking create, edit, file confirm, file delete and booking delete bump once each', async () => {
    await bumps(
      tripId,
      () =>
        call(EDITOR, 'POST', `${base}/bookings`, {
          id: bookingId,
          type: 'hotel',
          title: 'Beach stay',
          startDay: '2026-12-20',
          endDay: '2026-12-23',
        }),
      201,
    )
    await bumps(tripId, () => call(OWNER, 'PATCH', `${base}/bookings/${bookingId}`, { notes: 'Late check in' }), 200)
    // Asking for an upload link writes nothing, so it bumps nothing.
    await bumps(
      tripId,
      () => call(OWNER, 'POST', `${base}/bookings/${bookingId}/attachments/upload`, { id: fileId, ...pdf }),
      200,
      0,
    )
    files.put(attachmentKey(tripId, fileId), pdf.size, pdf.contentType)
    await bumps(
      tripId,
      () => call(OWNER, 'POST', `${base}/bookings/${bookingId}/attachments/${fileId}/confirm`, pdf),
      201,
    )
    await bumps(
      tripId,
      () => call(OWNER, 'POST', `${base}/bookings/${bookingId}/attachments/${fileId}/confirm`, pdf),
      200,
      0,
    )
    await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/attachments/${fileId}`), 204)
  })

  const contactId = uuidv7()
  await check(
    'AC-13 contact create, edit and delete bump once each; a booking delete that unlinks a contact bumps once',
    async () => {
      await bumps(
        tripId,
        () =>
          call(EDITOR, 'POST', `${base}/contacts`, {
            id: contactId,
            name: 'Raju',
            role: 'driver',
            phone: '098765 43210',
            hasWhatsApp: true,
            link: { kind: 'booking', id: bookingId },
          }),
        201,
      )
      await bumps(
        tripId,
        () => call(OWNER, 'PATCH', `${base}/contacts/${contactId}`, { notes: 'Waits at gate 2' }),
        200,
      )
      await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/bookings/${bookingId}`), 204)
      await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/contacts/${contactId}`), 204)
    },
  )

  await check('AC-14 sync sends every trip when the phone has none, and nothing when it is up to date', async () => {
    const first = await call(EDITOR, 'POST', '/sync', { have: {} })
    assert.equal(first.status, 200)
    assert.equal(first.body.trips.length, 1)
    assert.equal(first.body.changed.length, 1)
    const t = first.body.changed[0]
    assert.equal(t.trip.id, tripId)
    assert.equal(t.rev, await revOf(tripId))
    assert.deepEqual(
      t.items.map((i: { id: string }) => i.id),
      [itemA],
    )
    assert.deepEqual(first.body.gone, [])

    const again = await call(EDITOR, 'POST', '/sync', { have: { [tripId]: t.rev } })
    assert.equal(again.body.changed.length, 0)
    assert.equal(again.body.trips.length, 1, 'the trips list always comes back')
  })

  await check('AC-14 a companion edit makes the trip changed again, with the new data', async () => {
    const rev = (await revOf(tripId))!
    await call(OWNER, 'PATCH', `${base}/items/${itemA}`, { title: 'Fort walk at dawn' })
    const r = await call(EDITOR, 'POST', '/sync', { have: { [tripId]: rev } })
    assert.equal(r.body.changed.length, 1)
    assert.equal(r.body.changed[0].rev, rev + 1)
    assert.equal(r.body.changed[0].items[0].title, 'Fort walk at dawn')
  })

  await check('AC-14 a trip saved before revisions existed counts as 0 and still syncs', async () => {
    await trips.updateOne({ _id: tripId }, { $unset: { rev: '' } })
    const r = await call(EDITOR, 'POST', '/sync', { have: { [tripId]: 5 } })
    assert.equal(r.body.changed[0].rev, 0)
    await call(OWNER, 'PATCH', base, { name: 'Goa trip' })
    assert.equal(await revOf(tripId), 1, '$inc on a missing rev starts it at 1')
  })

  await check('AC-15 removed, left and deleted trips come back in gone; unknown ids too', async () => {
    const leaveId = uuidv7()
    const deleteId = uuidv7()
    for (const id of [leaveId, deleteId]) {
      const r = await call(OWNER, 'POST', '/trips', {
        id,
        name: 'Side trip',
        destinations: ['Pune'],
        startDay: '2027-01-10',
        endDay: '2027-01-12',
        cover: 'city',
      })
      await call(EDITOR, 'POST', `/invites/${r.body.inviteToken}/join`)
    }
    const have = Object.fromEntries(
      (await call(EDITOR, 'POST', '/sync', { have: {} })).body.changed.map(
        (c: { trip: { id: string }; rev: number }) => [c.trip.id, c.rev],
      ),
    )
    assert.equal(Object.keys(have).length, 3)

    await bumps(leaveId, () => call(EDITOR, 'POST', `/trips/${leaveId}/leave`), 204)
    await call(OWNER, 'DELETE', `/trips/${deleteId}`)
    await bumps(tripId, () => call(OWNER, 'DELETE', `${base}/members/${EDITOR}`), 200)

    const stranger = uuidv7()
    const r = await call(EDITOR, 'POST', '/sync', { have: { ...have, [stranger]: 1 } })
    assert.deepEqual([...r.body.gone].sort(), [tripId, leaveId, deleteId, stranger].sort())
    assert.equal(r.body.trips.length, 0)
    assert.equal(r.body.changed.length, 0)
  })

  await check('AC-4 sync needs a session; a bad have is refused', async () => {
    assert.equal((await call(null, 'POST', '/sync', { have: {} })).status, 401)
    assert.equal((await call(OWNER, 'POST', '/sync', { have: { 'not-a-uuid': 1 } })).status, 400)
    assert.equal((await call(OWNER, 'POST', '/sync', { have: { [tripId]: -1 } })).status, 400)
  })

  console.log(`All ${passed} sync checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
