/**
 * Route checks for spec 0009 (AC-5, AC-6, AC-8, AC-12, AC-13, AC-14). Runs the
 * real contact, booking and item routes against a THROWAWAY database on your
 * Atlas cluster (travel_album_check_<random>) and drops it at the end. Sign in
 * is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:contacts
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
const { bookings, contacts, items, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { LIMITS } = await import('../shared/limits.js')
const { makeBooking, makeContact, makeItem, makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv

const NAMES: Record<string, string> = { [OWNER]: 'Asha', [EDITOR]: 'Ravi', [STRANGER]: 'Meera' }

const app = new Hono<AppEnv>()
  .basePath('/api')
  .use(async (c, next) => {
    const id = c.req.header('x-test-user')
    c.set('user', id ? { id, name: NAMES[id] ?? 'Someone', email: `${id}@example.com`, image: null } : null)
    await next()
  })
  .route('/trips', tripRoutes)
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

const newContact = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  name: 'Raju',
  role: 'driver',
  phone: '098765 43210',
  hasWhatsApp: true,
  ...over,
})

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
  const trip = makeTrip({
    startDay: '2026-12-20',
    endDay: '2026-12-24',
    members: [
      { userId: OWNER, role: 'owner', joinedAt: '2026-11-01T00:00:00.000Z' },
      { userId: EDITOR, role: 'editor', joinedAt: '2026-11-01T00:00:00.000Z' },
    ],
  })
  const other = makeTrip({
    inviteToken: 'b'.repeat(43),
    members: [{ userId: STRANGER, role: 'owner', joinedAt: '2026-11-01T00:00:00.000Z' }],
  })
  await trips.insertMany([trip, other])
  const base = `/trips/${trip._id}/contacts`

  let raju!: { id: string }
  await check('AC-5, AC-6 create normalizes the phone; notes and link default', async () => {
    const input = newContact({ link: { kind: 'day', day: '2026-12-21' } })
    const r = await call(OWNER, 'POST', base, input)
    assert.equal(r.status, 201)
    assert.equal(r.body.phone, '+919876543210')
    assert.equal(r.body.notes, '')
    assert.deepEqual(r.body.link, { kind: 'day', day: '2026-12-21' })
    assert.ok(!('tripId' in r.body))
    raju = r.body
  })

  await check('AC-6 other countries keep their code; nonsense is 400', async () => {
    const r = await call(OWNER, 'POST', base, newContact({ name: 'Somchai', phone: '+66 81 234 5678' }))
    assert.equal(r.body.phone, '+66812345678')
    const bad = await call(OWNER, 'POST', base, newContact({ phone: '12345' }))
    assert.equal(bad.status, 400)
    assert.ok(bad.body.error.fields.phone)
  })

  await check('Create is idempotent by id (Undo reuses it)', async () => {
    const again = await call(EDITOR, 'POST', base, { ...newContact(), id: raju.id })
    assert.equal(again.status, 200)
    assert.equal(again.body.name, 'Raju')
  })

  await check('AC-14 link checks: a day outside the trip or another trip booking is 400', async () => {
    assert.equal(
      (await call(OWNER, 'POST', base, newContact({ link: { kind: 'day', day: '2026-12-30' } }))).status,
      400,
    )
    const foreign = makeBooking(other)
    await bookings.insertOne(foreign)
    assert.equal(
      (await call(OWNER, 'POST', base, newContact({ link: { kind: 'booking', id: foreign._id } }))).status,
      400,
    )
  })

  await check('AC-8 patch changes only what is sent; a deleted contact is 404', async () => {
    const r = await call(EDITOR, 'PATCH', `${base}/${raju.id}`, { notes: 'Waits at gate 2' })
    assert.equal(r.status, 200)
    assert.equal(r.body.notes, 'Waits at gate 2')
    assert.equal(r.body.name, 'Raju')
    assert.equal((await call(OWNER, 'PATCH', `${base}/${uuidv7()}`, { notes: 'x' })).status, 404)
  })

  await check('AC-12 deleting a booking unlinks its contacts, which stay', async () => {
    const hotel = makeBooking(trip, { type: 'hotel', title: 'Hotel Marina' } as never)
    await bookings.insertOne(hotel)
    const r = await call(
      OWNER,
      'POST',
      base,
      newContact({ name: 'Front desk', role: 'hotel', link: { kind: 'booking', id: hotel._id } }),
    )
    assert.equal(r.status, 201)
    assert.equal((await call(OWNER, 'DELETE', `/trips/${trip._id}/bookings/${hotel._id}`)).status, 204)
    const after = await contacts.findOne({ _id: r.body.id })
    assert.ok(after)
    assert.equal(after.link, null)
  })

  await check('AC-12 deleting an item unlinks its contacts', async () => {
    const item = makeItem(trip)
    await items.insertOne(item)
    const guide = makeContact(trip, { link: { kind: 'item', id: item._id } })
    await contacts.insertOne(guide)
    assert.equal((await call(OWNER, 'DELETE', `/trips/${trip._id}/items/${item._id}`)).status, 204)
    assert.equal((await contacts.findOne({ _id: guide._id }))?.link, null)
  })

  await check('AC-14 a stranger gets 403; a contact of another trip is 404', async () => {
    assert.equal((await call(STRANGER, 'GET', base)).status, 403)
    assert.equal((await call(STRANGER, 'POST', base, newContact())).status, 403)
    const theirs = makeContact(other)
    await contacts.insertOne(theirs)
    assert.equal((await call(OWNER, 'PATCH', `${base}/${theirs._id}`, { name: 'x' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${theirs._id}`)).status, 404)
    const list = (await call(EDITOR, 'GET', base)).body as { id: string }[]
    assert.ok(!list.some((c) => c.id === theirs._id))
  })

  await check('AC-11 delete then create with the same id brings it back', async () => {
    const before = (await call(OWNER, 'GET', base)).body.find((c: { id: string }) => c.id === raju.id)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${raju.id}`)).status, 204)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${raju.id}`)).status, 404)
    const back = await call(OWNER, 'POST', base, {
      id: raju.id,
      name: before.name,
      role: before.role,
      phone: before.phone,
      hasWhatsApp: before.hasWhatsApp,
      notes: before.notes,
      link: before.link,
    })
    assert.equal(back.status, 201)
    assert.equal(back.body.notes, 'Waits at gate 2')
  })

  await check('AC-13 the 201st contact is refused', async () => {
    const have = await contacts.countDocuments({ tripId: trip._id })
    await contacts.insertMany(Array.from({ length: LIMITS.contacts - have }, () => makeContact(trip)))
    const r = await call(OWNER, 'POST', base, newContact())
    assert.equal(r.status, 409)
    assert.equal(r.body.error.message, `This trip already has ${LIMITS.contacts} contacts`)
  })

  console.log(`All ${passed} contact route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
