/**
 * Route checks for spec 0005 (AC-3, AC-5, AC-6, AC-8, AC-9, AC-10, AC-11,
 * AC-12, AC-15). Runs the real trip and invite routes against a THROWAWAY
 * database on your Atlas cluster (travel_album_check_<random>) and drops it at
 * the end. Sign in is stood in for by an `x-test-user` header, so this needs
 * no Better Auth session. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:trips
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
const { items, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { inviteRoutes } = await import('../server/routes/invites.js')
const { isOptionalSessionPath } = await import('../server/guard.js')
const { makeItem, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv
type TripView = import('../shared/schema/index.js').TripView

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

const newTrip = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  name: 'Kerala with friends',
  destinations: ['Kochi', 'Munnar'],
  startDay: '2026-12-20',
  endDay: '2026-12-25',
  cover: 'ocean',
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

  const input = newTrip()
  let view!: TripView

  await check('AC-2 create makes you owner with 4 categories, INR and an invite link', async () => {
    const r = await call(OWNER, 'POST', '/trips', input)
    assert.equal(r.status, 201)
    view = r.body
    assert.equal(view.myRole, 'owner')
    assert.equal(view.categories.length, 4)
    assert.equal(view.currency, 'INR')
    assert.match(view.inviteToken!, /^[A-Za-z0-9_-]{43}$/)
    assert.deepEqual(
      view.members.map((m) => m.name),
      ['Asha'],
    )
  })

  await check('AC-3 sending the same create again returns the same trip, once', async () => {
    const [a, b] = await Promise.all([call(OWNER, 'POST', '/trips', input), call(OWNER, 'POST', '/trips', input)])
    assert.deepEqual([a.status, b.status], [200, 200])
    assert.equal(a.body.id, view.id)
    assert.equal(await trips.countDocuments({ _id: input.id }), 1)
    assert.equal((await call(STRANGER, 'POST', '/trips', input)).status, 409)
  })

  await check('AC-2 bad input is a 400 with field messages', async () => {
    const r = await call(OWNER, 'POST', '/trips', newTrip({ name: '  ', endDay: '2026-12-01' }))
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'validation_error')
    assert.ok(r.body.error.fields.name)
    const long = await call(OWNER, 'POST', '/trips', newTrip({ startDay: '2026-01-01', endDay: '2026-03-15' }))
    assert.equal(long.status, 400)
  })

  await check('AC-8 the invite preview shows public fields only; a bad link is 404', async () => {
    const r = await call(null, 'GET', `/invites/${view.inviteToken}`)
    assert.equal(r.status, 200)
    assert.deepEqual(Object.keys(r.body).sort(), [
      'cover',
      'coverPhoto',
      'endDay',
      'full',
      'memberCount',
      'memberTripId',
      'name',
      'startDay',
    ]) // coverPhoto: spec 0008
    assert.equal(r.body.memberTripId, null)
    assert.equal(r.body.memberCount, 1)
    assert.equal((await call(OWNER, 'GET', `/invites/${view.inviteToken}`)).body.memberTripId, view.id)
    assert.equal((await call(null, 'GET', `/invites/${'x'.repeat(43)}`)).status, 404)
    assert.ok(isOptionalSessionPath('GET', `/api/invites/${view.inviteToken}`))
    assert.ok(!isOptionalSessionPath('POST', `/api/invites/${view.inviteToken}/join`))
  })

  await check('AC-9 joining adds an editor; joining again just returns the trip', async () => {
    const r = await call(EDITOR, 'POST', `/invites/${view.inviteToken}/join`)
    assert.deepEqual(r, { status: 200, body: { tripId: view.id } })
    const again = await call(EDITOR, 'POST', `/invites/${view.inviteToken}/join`)
    assert.deepEqual(again, { status: 200, body: { tripId: view.id } })
    const t = await call(EDITOR, 'GET', `/trips/${view.id}`)
    assert.equal(t.body.myRole, 'editor')
    assert.equal(t.body.members.length, 2)
  })

  await check('AC-9 two joins at the same moment never go over 20', async () => {
    const big = newTrip()
    const made = (await call(OWNER, 'POST', '/trips', big)).body as TripView
    const at = new Date().toISOString()
    const fillers = Array.from({ length: 18 }, (_, i) => ({
      userId: `filler${i}`,
      role: 'editor' as const,
      joinedAt: at,
    }))
    await trips.updateOne({ _id: made.id }, { $push: { members: { $each: fillers } } })
    const results = await Promise.all(
      [EDITOR, STRANGER].map((u) => call(u, 'POST', `/invites/${made.inviteToken}/join`)),
    )
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
    assert.equal((await trips.findOne({ _id: made.id }))!.members.length, 20)
    const preview = await call(null, 'GET', `/invites/${made.inviteToken}`)
    assert.equal(preview.body.full, true)
  })

  await check('AC-1 the list holds only your trips, with a stage and the first members', async () => {
    const mine = await call(EDITOR, 'GET', '/trips')
    assert.ok(mine.body.some((c: { id: string }) => c.id === view.id))
    const card = mine.body.find((c: { id: string }) => c.id === view.id)
    assert.equal(card.memberCount, 2)
    assert.deepEqual(
      card.members.map((m: { name: string }) => m.name),
      ['Asha', 'Ravi'],
    )
    assert.ok(['planning', 'live', 'completed'].includes(card.stage))
    const theirs = await call(STRANGER, 'GET', '/trips')
    assert.ok(!theirs.body.some((c: { id: string }) => c.id === view.id))
  })

  await check('AC-15 permission matrix: stranger 403, missing 404, editor 403 on owner actions', async () => {
    const missing = uuidv7()
    assert.equal((await call(STRANGER, 'GET', `/trips/${view.id}`)).status, 403)
    assert.equal((await call(STRANGER, 'PATCH', `/trips/${view.id}`, { name: 'Mine now' })).status, 403)
    assert.equal((await call(OWNER, 'GET', `/trips/${missing}`)).status, 404)
    assert.equal((await call(EDITOR, 'DELETE', `/trips/${view.id}`)).status, 403)
    assert.equal((await call(EDITOR, 'POST', `/trips/${view.id}/invite/reset`)).status, 403)
    assert.equal((await call(EDITOR, 'DELETE', `/trips/${view.id}/members/${OWNER}`)).status, 403)
    assert.equal((await call(EDITOR, 'POST', `/trips/${view.id}/owner`, { userId: EDITOR })).status, 403)
    assert.equal((await call(null, 'GET', '/trips')).status, 401)
  })

  await check('AC-5 members edit; only the fields sent change, so two edits both keep theirs', async () => {
    const a = await call(EDITOR, 'PATCH', `/trips/${view.id}`, { name: 'Kerala 2026' })
    const b = await call(OWNER, 'PATCH', `/trips/${view.id}`, { cover: 'lagoon' })
    assert.deepEqual([a.status, b.status], [200, 200])
    assert.equal(b.body.name, 'Kerala 2026')
    assert.equal(b.body.cover, 'lagoon')
    assert.equal((await call(OWNER, 'PATCH', `/trips/${view.id}`, {})).status, 400)
  })

  await check('AC-6 a date change that moves items asks first (409), then shifts or keeps', async () => {
    const trip = (await trips.findOne({ _id: view.id }))!
    const item = makeItem(trip, { startDay: '2026-12-24', categoryId: trip.categories[0]!.id })
    await items.insertOne(item)

    const ask = await call(OWNER, 'PATCH', `/trips/${view.id}`, { startDay: '2026-12-22', endDay: '2026-12-27' })
    assert.equal(ask.status, 409)
    assert.deepEqual(ask.body.error.fields, { dateMode: 'required', affected: '1' })
    assert.equal((await trips.findOne({ _id: view.id }))!.startDay, '2026-12-20')

    const shifted = await call(OWNER, 'PATCH', `/trips/${view.id}`, {
      startDay: '2026-12-22',
      endDay: '2026-12-27',
      dateMode: 'shift',
    })
    assert.equal(shifted.status, 200)
    assert.equal((await items.findOne({ _id: item._id }))!.startDay, '2026-12-26')

    const kept = await call(OWNER, 'PATCH', `/trips/${view.id}`, { endDay: '2026-12-24', dateMode: 'trim' })
    assert.equal(kept.status, 200)
    assert.equal((await items.findOne({ _id: item._id }))!.startDay, null)

    // No scheduled item affected now: saves without asking.
    assert.equal((await call(OWNER, 'PATCH', `/trips/${view.id}`, { endDay: '2026-12-28' })).status, 200)
    assert.equal((await call(OWNER, 'PATCH', `/trips/${view.id}`, { endDay: '2026-12-01' })).status, 400)
  })

  await check('AC-11 the owner cannot leave while others remain; an editor can', async () => {
    const r = await call(OWNER, 'POST', `/trips/${view.id}/leave`)
    assert.equal(r.status, 409)
    await call(STRANGER, 'POST', `/invites/${(await trips.findOne({ _id: view.id }))!.inviteToken}/join`)
    assert.equal((await call(STRANGER, 'POST', `/trips/${view.id}/leave`)).status, 204)
    assert.equal((await call(STRANGER, 'GET', `/trips/${view.id}`)).status, 403)
  })

  await check('AC-10 hand over makes you an editor; remove cuts access and resets the link', async () => {
    const handed = await call(OWNER, 'POST', `/trips/${view.id}/owner`, { userId: EDITOR })
    assert.equal(handed.status, 200)
    assert.equal(handed.body.myRole, 'editor')
    assert.equal((await call(OWNER, 'POST', `/trips/${view.id}/owner`, { userId: STRANGER })).status, 403)
    // Back again, so the original owner removes the editor.
    assert.equal((await call(EDITOR, 'POST', `/trips/${view.id}/owner`, { userId: OWNER })).status, 200)
    assert.equal((await call(OWNER, 'POST', `/trips/${view.id}/owner`, { userId: STRANGER })).status, 409)

    const oldToken = (await trips.findOne({ _id: view.id }))!.inviteToken!
    assert.equal((await call(OWNER, 'DELETE', `/trips/${view.id}/members/${STRANGER}`)).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `/trips/${view.id}/members/${OWNER}`)).status, 409)
    const removed = await call(OWNER, 'DELETE', `/trips/${view.id}/members/${EDITOR}`)
    assert.equal(removed.status, 200)
    assert.deepEqual(
      removed.body.members.map((m: { userId: string }) => m.userId),
      [OWNER],
    )
    assert.equal((await call(EDITOR, 'GET', `/trips/${view.id}`)).status, 403)
    assert.equal((await call(EDITOR, 'GET', `/invites/${oldToken}`)).status, 404)
  })

  await check('AC-7 reset link: the old one stops working', async () => {
    const before = (await trips.findOne({ _id: view.id }))!.inviteToken!
    const r = await call(OWNER, 'POST', `/trips/${view.id}/invite/reset`)
    assert.equal(r.status, 200)
    assert.notEqual(r.body.inviteToken, before)
    assert.equal((await call(null, 'GET', `/invites/${before}`)).status, 404)
    assert.equal((await call(null, 'GET', `/invites/${r.body.inviteToken}`)).status, 200)
  })

  await check('AC-12 the owner deletes the trip and everything in it; then it is 404', async () => {
    assert.equal((await call(OWNER, 'DELETE', `/trips/${view.id}`)).status, 204)
    assert.equal((await call(OWNER, 'GET', `/trips/${view.id}`)).status, 404)
    assert.equal(await items.countDocuments({ tripId: view.id }), 0)
    assert.ok(!(await call(OWNER, 'GET', '/trips')).body.some((c: { id: string }) => c.id === view.id))
  })

  console.log(`All ${passed} trip route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
