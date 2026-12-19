/**
 * Route checks for spec 0010 (AC-2, AC-3, AC-9, AC-17, AC-19).
 * Runs the real stage, done and item routes against a THROWAWAY database on
 * your Atlas cluster (travel_album_check_<random>) and drops it at the end.
 * Sign in is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:today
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
const { users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { inviteRoutes } = await import('../server/routes/invites.js')
const { OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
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

  // Far in the future, so the dates alone always say planning.
  const trip = (
    await call(OWNER, 'POST', '/trips', {
      id: uuidv7(),
      name: 'Munnar',
      destinations: ['Kerala'],
      startDay: '2030-12-20',
      endDay: '2030-12-24',
      cover: 'forest',
    })
  ).body as TripView
  await call(EDITOR, 'POST', `/invites/${trip.inviteToken}/join`)
  const base = `/trips/${trip.id}`
  const D2 = '2030-12-21'

  await check('AC-2 any member starts the trip by hand, ends it, and goes back to the dates', async () => {
    assert.equal(trip.stage, 'planning')
    const live = await call(EDITOR, 'PUT', `${base}/stage`, { stageOverride: 'live' })
    assert.equal(live.status, 200)
    assert.equal(live.body.stage, 'live')
    assert.equal(live.body.stageOverride, 'live')
    const again = await call(EDITOR, 'PUT', `${base}/stage`, { stageOverride: 'live' })
    assert.equal(again.body.stage, 'live', 'repeating the same set is safe')
    const ended = await call(OWNER, 'PUT', `${base}/stage`, { stageOverride: 'completed' })
    assert.equal(ended.body.stage, 'completed')
    const back = await call(OWNER, 'PUT', `${base}/stage`, { stageOverride: null })
    assert.equal(back.body.stage, 'planning')
    assert.equal(back.body.stageOverride, null)
    assert.equal((await call(EDITOR, 'GET', base)).body.stage, 'planning', 'a companion sees it on the next load')
  })

  await check('AC-3 the stage can never be set back to planning', async () => {
    const r = await call(OWNER, 'PUT', `${base}/stage`, { stageOverride: 'planning' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'validation_error')
  })

  const museumId = uuidv7()
  await check('AC-17 an item saves an end time and shows it back', async () => {
    const r = await call(OWNER, 'POST', `${base}/items`, {
      id: museumId,
      title: 'Museum',
      startDay: D2,
      startTime: '10:00',
      endTime: '12:30',
    })
    assert.equal(r.status, 201)
    const item = r.body as ItemView
    assert.equal(item.endAt, istMoment(D2, '12:30'))
    assert.equal(item.endTime, '12:30')
  })

  await check('AC-17 an end before the start, or without a start, is refused on the endTime field', async () => {
    const early = await call(OWNER, 'POST', `${base}/items`, {
      id: uuidv7(),
      title: 'Lunch',
      startDay: D2,
      startTime: '13:00',
      endTime: '12:00',
    })
    assert.equal(early.status, 400)
    assert.equal(early.body.error.fields.endTime, 'End time must not be before the start time')
    const noStart = await call(OWNER, 'POST', `${base}/items`, {
      id: uuidv7(),
      title: 'Walk',
      startDay: D2,
      endTime: '12:00',
    })
    assert.equal(noStart.status, 400)
    assert.ok(noStart.body.error.fields.endTime)
  })

  await check('AC-17 moving the day keeps the end clock; clearing the start clears the end', async () => {
    const moved = await call(OWNER, 'PATCH', `${base}/items/${museumId}`, { startDay: '2030-12-22' })
    assert.equal(moved.status, 200)
    assert.equal(moved.body.endAt, istMoment('2030-12-22', '12:30'))
    const later = await call(OWNER, 'PATCH', `${base}/items/${museumId}`, { startTime: '13:00' })
    assert.equal(later.status, 400, 'a start after the kept end is refused')
    assert.ok(later.body.error.fields.endTime)
    const cleared = await call(OWNER, 'PATCH', `${base}/items/${museumId}`, { startTime: null })
    assert.equal(cleared.body.startAt, null)
    assert.equal(cleared.body.endAt, null)
  })

  await check('AC-9 any member ticks and unticks an item for the group; repeating is safe', async () => {
    const done = await call(EDITOR, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: 'done' })
    assert.equal(done.status, 200)
    assert.equal(done.body.doneOverride, 'done')
    assert.equal((await call(EDITOR, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: 'done' })).status, 200)
    const list = (await call(OWNER, 'GET', `${base}/items`)).body as ItemView[]
    assert.equal(list.find((i) => i.id === museumId)?.doneOverride, 'done', 'the owner sees the tick')
    const clock = await call(OWNER, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: null })
    assert.equal(clock.body.doneOverride, null)
    const bad = await call(OWNER, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: 'maybe' })
    assert.equal(bad.status, 400)
  })

  await check("AC-19 strangers get 403, a gone item or another trip's item is 404", async () => {
    assert.equal((await call(STRANGER, 'PUT', `${base}/stage`, { stageOverride: 'live' })).status, 403)
    assert.equal((await call(STRANGER, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: 'done' })).status, 403)
    assert.equal((await call(OWNER, 'PUT', `/trips/${uuidv7()}/stage`, { stageOverride: 'live' })).status, 404)

    const other = (
      await call(OWNER, 'POST', '/trips', {
        id: uuidv7(),
        name: 'Other',
        destinations: ['Goa'],
        startDay: '2030-11-01',
        endDay: '2030-11-02',
        cover: 'ocean',
      })
    ).body as TripView
    assert.equal(
      (await call(OWNER, 'PUT', `/trips/${other.id}/items/${museumId}/done`, { doneOverride: 'done' })).status,
      404,
    )

    await call(OWNER, 'DELETE', `${base}/items/${museumId}`)
    assert.equal((await call(EDITOR, 'PUT', `${base}/items/${museumId}/done`, { doneOverride: 'done' })).status, 404)
  })

  console.log(`All ${passed} today route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
