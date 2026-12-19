/**
 * Route checks for spec 0006 (AC-3 to AC-10, AC-12, AC-13, AC-14, AC-16).
 * Runs the real itinerary routes against a THROWAWAY database on your Atlas
 * cluster (travel_album_check_<random>) and drops it at the end. Sign in is
 * stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:items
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
const { makeItem, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
const { istMoment } = await import('../shared/time.js')
type AppEnv = import('../server/guard.js').AppEnv
type TripView = import('../shared/schema/index.js').TripView
type ItemView = import('../shared/schema/index.js').ItemView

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

  const trip = (
    await call(OWNER, 'POST', '/trips', {
      id: uuidv7(),
      name: 'Goa',
      destinations: ['Panaji'],
      startDay: '2026-12-20',
      endDay: '2026-12-24',
      cover: 'lagoon',
    })
  ).body as TripView
  await call(EDITOR, 'POST', `/invites/${trip.inviteToken}/join`)
  const base = `/trips/${trip.id}`
  const list = async (user = OWNER) => (await call(user, 'GET', `${base}/items`)).body as ItemView[]

  const lunch = {
    id: uuidv7(),
    title: 'Lunch at Ritz',
    startDay: '2026-12-21',
    startTime: '13:00',
    categoryId: trip.categories[1]!.id,
  }
  const checkIn = { id: uuidv7(), title: 'Check in', startDay: '2026-12-21' }
  const snacks = { id: uuidv7(), title: 'Buy snacks', startDay: '2026-12-21' }

  await check('AC-3 an editor adds items; the time is India time; untimed ones go to the end of the day', async () => {
    const r = await call(EDITOR, 'POST', `${base}/items`, lunch)
    assert.equal(r.status, 201)
    assert.equal(r.body.startAt, istMoment('2026-12-21', '13:00'))
    assert.equal(r.body.startTime, '13:00')
    assert.equal(r.body.createdBy, EDITOR)
    const a = (await call(OWNER, 'POST', `${base}/items`, checkIn)).body as ItemView
    const b = (await call(OWNER, 'POST', `${base}/items`, snacks)).body as ItemView
    assert.ok(a.sortKey < b.sortKey)
  })

  await check('AC-11 a companion sees the items on their next load', async () => {
    assert.deepEqual((await list(EDITOR)).map((x) => x.title).sort(), ['Buy snacks', 'Check in', 'Lunch at Ritz'])
  })

  await check('AC-16 the same create again returns the item once; an id from another trip is 409', async () => {
    const [x, y] = await Promise.all([
      call(OWNER, 'POST', `${base}/items`, checkIn),
      call(OWNER, 'POST', `${base}/items`, checkIn),
    ])
    assert.deepEqual([x.status, y.status], [200, 200])
    assert.equal(await items.countDocuments({ _id: checkIn.id }), 1)
    const other = (
      await call(STRANGER, 'POST', '/trips', {
        id: uuidv7(),
        name: 'Other',
        destinations: [],
        startDay: '2026-12-20',
        endDay: '2026-12-21',
        cover: 'dusk',
      })
    ).body as TripView
    assert.equal((await call(STRANGER, 'POST', `/trips/${other.id}/items`, checkIn)).status, 409)
  })

  await check('AC-4 changing the day keeps the time and sends the item to the end of the new day', async () => {
    const r = await call(OWNER, 'PATCH', `${base}/items/${lunch.id}`, { startDay: '2026-12-23' })
    assert.equal(r.status, 200)
    assert.equal(r.body.startAt, istMoment('2026-12-23', '13:00'))
    const stored = (await items.findOne({ _id: lunch.id }))!
    assert.equal(stored.title, 'Lunch at Ritz')
    assert.equal(stored.updatedBy, OWNER)
  })

  await check('AC-4 a multi day item keeps its length; a span past the trip is refused on the last day', async () => {
    const trek = (
      await call(OWNER, 'POST', `${base}/items`, {
        id: uuidv7(),
        title: 'Trek',
        startDay: '2026-12-20',
        endDay: '2026-12-22',
      })
    ).body as ItemView
    const moved = await call(OWNER, 'PATCH', `${base}/items/${trek.id}`, { startDay: '2026-12-21' })
    assert.equal(moved.body.endDay, '2026-12-23')
    const tooFar = await call(OWNER, 'PATCH', `${base}/items/${trek.id}`, { startDay: '2026-12-23' })
    assert.equal(tooFar.status, 400)
    assert.ok(tooFar.body.error.fields.endDay)
  })

  await check('AC-6 move puts an item between its neighbours; a stale neighbour falls back to the end', async () => {
    const r = await call(OWNER, 'POST', `${base}/items/${snacks.id}/move`, { beforeId: null, afterId: checkIn.id })
    assert.equal(r.status, 200)
    const day = (await list())
      .filter((x) => x.id === snacks.id || x.id === checkIn.id)
      .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
    assert.deepEqual(
      day.map((x) => x.title),
      ['Buy snacks', 'Check in'],
    )
    // Neighbours given in the wrong order (a companion moved them): goes to the end, still valid.
    const back = await call(OWNER, 'POST', `${base}/items/${snacks.id}/move`, {
      beforeId: checkIn.id,
      afterId: lunch.id,
    })
    assert.equal(back.status, 200)
    assert.ok(back.body.sortKey > day[1]!.sortKey)
    assert.equal(
      (await call(OWNER, 'POST', `${base}/items/${lunch.id}/move`, { beforeId: null, afterId: null })).status,
      400,
    )
  })

  await check('AC-7, AC-12 bad input is a 400 with field messages', async () => {
    const js = await call(OWNER, 'POST', `${base}/items`, {
      id: uuidv7(),
      title: 'X',
      place: { name: 'Y', mapsUrl: 'javascript:alert(1)' },
    })
    assert.equal(js.status, 400)
    assert.ok(js.body.error.fields['place.mapsUrl'])
    const outside = await call(OWNER, 'POST', `${base}/items`, { id: uuidv7(), title: 'X', startDay: '2026-12-28' })
    assert.equal(outside.status, 400)
    assert.ok(outside.body.error.fields.startDay)
    assert.equal((await call(OWNER, 'POST', `${base}/items`, { id: uuidv7(), title: '  ' })).status, 400)
  })

  await check('AC-5 delete then Undo puts it back with the same id and order', async () => {
    const before = (await list()).find((x) => x.id === checkIn.id)!
    assert.equal((await call(OWNER, 'DELETE', `${base}/items/${checkIn.id}`)).status, 204)
    const {
      id: _ignore,
      tripId: _t,
      createdAt: _c,
      updatedAt: _u,
      createdBy: _cb,
      updatedBy: _ub,
      startAt: _s,
      endAt: _e,
      doneOverride: _d,
      ...rest
    } = before
    void [_ignore, _t, _c, _u, _cb, _ub, _s, _e, _d]
    const restored = await call(OWNER, 'POST', `${base}/items`, { id: before.id, ...rest, place: null })
    assert.equal(restored.status, 201)
    assert.equal(restored.body.sortKey, before.sortKey)
  })

  await check('AC-14 editing, moving or deleting an item that is gone is a 404', async () => {
    const gone = uuidv7()
    assert.equal((await call(OWNER, 'PATCH', `${base}/items/${gone}`, { title: 'x' })).status, 404)
    assert.equal(
      (await call(OWNER, 'POST', `${base}/items/${gone}/move`, { beforeId: null, afterId: null })).status,
      404,
    )
    assert.equal((await call(OWNER, 'DELETE', `${base}/items/${gone}`)).status, 404)
  })

  await check("AC-13 a stranger gets 403 on every route; another trip's item id is 404 here", async () => {
    assert.equal((await call(STRANGER, 'GET', `${base}/items`)).status, 403)
    assert.equal((await call(STRANGER, 'POST', `${base}/items`, { id: uuidv7(), title: 'X' })).status, 403)
    assert.equal((await call(STRANGER, 'PATCH', `${base}/items/${snacks.id}`, { title: 'X' })).status, 403)
    assert.equal((await call(STRANGER, 'DELETE', `${base}/items/${snacks.id}`)).status, 403)
    assert.equal((await call(STRANGER, 'PUT', `${base}/days/2026-12-21`, { title: 'X' })).status, 403)
    assert.equal(
      (await call(STRANGER, 'POST', `${base}/categories`, { id: uuidv7(), name: 'X', icon: 'other' })).status,
      403,
    )
    const other = (await call(STRANGER, 'GET', '/trips')).body[0] as { id: string }
    const theirs = (await call(STRANGER, 'POST', `/trips/${other.id}/items`, { id: uuidv7(), title: 'Theirs' }))
      .body as ItemView
    assert.equal((await call(OWNER, 'PATCH', `${base}/items/${theirs.id}`, { title: 'Mine now' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/items/${theirs.id}`)).status, 404)
  })

  await check('AC-8 day title and note set, show in the view, and clear', async () => {
    const r = await call(EDITOR, 'PUT', `${base}/days/2026-12-21`, { title: 'Old Goa', note: 'Wear hats' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.body.days['2026-12-21'], { title: 'Old Goa', note: 'Wear hats' })
    const cleared = await call(EDITOR, 'PUT', `${base}/days/2026-12-21`, { title: '', note: '' })
    assert.equal(cleared.body.days['2026-12-21'], undefined)
    assert.equal((await call(EDITOR, 'PUT', `${base}/days/2026-12-29`, { title: 'X' })).status, 400)
  })

  await check('AC-9 a new category is shared; duplicates and the 31st are 409', async () => {
    const r = await call(EDITOR, 'POST', `${base}/categories`, { id: uuidv7(), name: 'Nightlife', icon: 'drinks' })
    assert.equal(r.status, 200)
    assert.ok(r.body.categories.some((c: { name: string }) => c.name === 'Nightlife'))
    assert.equal(
      (await call(OWNER, 'POST', `${base}/categories`, { id: uuidv7(), name: ' nightlife ', icon: 'other' })).status,
      409,
    )
    const fill = Array.from({ length: 25 }, (_, i) => ({ id: uuidv7(), name: `C${i}`, icon: 'other' }))
    await trips.updateOne({ _id: trip.id }, { $push: { categories: { $each: fill } } })
    assert.equal(
      (await call(OWNER, 'POST', `${base}/categories`, { id: uuidv7(), name: 'One more', icon: 'other' })).status,
      409,
    )
  })

  await check('AC-10 currency changes freely, then locks once an item has a cost', async () => {
    assert.equal((await call(OWNER, 'PATCH', base, { currency: 'USD' })).body.currency, 'USD')
    await call(OWNER, 'PATCH', `${base}/items/${snacks.id}`, { estimatedCost: '12.5' })
    assert.equal((await items.findOne({ _id: snacks.id }))!.estimatedCost, '12.50')
    const locked = await call(OWNER, 'PATCH', base, { currency: 'EUR' })
    assert.equal(locked.status, 409)
    assert.ok(locked.body.error.fields.currency)
  })

  await check('AC-12 the 501st item is refused', async () => {
    const now = await items.countDocuments({ tripId: trip.id })
    const t = (await trips.findOne({ _id: trip.id }))!
    await items.insertMany(
      Array.from({ length: 500 - now }, (_, i) => makeItem(t, { startDay: null, sortKey: `b${i}`, categoryId: null })),
    )
    const r = await call(OWNER, 'POST', `${base}/items`, { id: uuidv7(), title: 'Too many' })
    assert.equal(r.status, 409)
  })

  console.log(`All ${passed} itinerary route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
