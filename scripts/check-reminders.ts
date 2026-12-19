/**
 * Route checks for spec 0012 (AC-8, AC-9, AC-10, AC-11, AC-12, AC-14). Calls
 * the reminder settings and read record routes and asserts: defaults for a
 * person who never saved; validation; muted ids for trips you are not in are
 * dropped on save and refused (404) on the muted route; read posts are
 * idempotent, one trip per request, 404 for a non member; reads list only your
 * own rows inside the 48 hour window; travel time is stored on items and
 * bookings; leaving or being removed clears your reads and unmutes the trip;
 * deleting a trip clears everyone's reads and mutes. Runs against a THROWAWAY
 * database on your Atlas cluster (travel_album_check_<random>) and drops it at
 * the end. Sign in is stood in for by an `x-test-user` header. Needs
 * MONGODB_URI in .env.
 *
 * Usage: pnpm check:reminders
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
const { notificationReads, reminderSettings, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { inviteRoutes } = await import('../server/routes/invites.js')
const { notificationRoutes } = await import('../server/routes/notifications.js')
const { reminderSettingsRoutes } = await import('../server/routes/reminder-settings.js')
const { useStorage: swapStorage } = await import('../server/storage/index.js')
const { createMemoryStorage } = await import('../server/storage/memory.js')
const { OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv

swapStorage(createMemoryStorage())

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
  .route('/reminder-settings', reminderSettingsRoutes)
  .route('/notifications', notificationRoutes)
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

const DEFAULTS = {
  beforeItem: true,
  morningSummary: true,
  leaveBy: true,
  leadMinutes: 30,
  flightLeadMinutes: 180,
  morningTime: '07:00',
  mutedTripIds: [] as string[],
}

const key = (type: string, id: string, at = '2026-12-21T04:30:00.000Z') => `${type}:item:${id}:${at}`
const readsOf = async (user: string) =>
  ((await call(user, 'GET', '/notifications/reads')).body.reads as { dedupeKey: string }[])
    .map((r) => r.dedupeKey)
    .sort()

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
  const otherId = uuidv7()
  const base = `/trips/${tripId}`
  const mk = async (id: string, name: string) => {
    const r = await call(OWNER, 'POST', '/trips', {
      id,
      name,
      destinations: ['Goa'],
      startDay: '2026-12-20',
      endDay: '2026-12-24',
      cover: 'ocean',
    })
    assert.equal(r.status, 201)
    return r.body.inviteToken as string
  }
  const token = await mk(tripId, 'Goa')
  await mk(otherId, 'Pune')
  assert.equal((await call(EDITOR, 'POST', `/invites/${token}/join`)).status, 200)

  await check('AC-10 a person who never saved gets the defaults; signed out gets 401', async () => {
    const r = await call(OWNER, 'GET', '/reminder-settings')
    assert.equal(r.status, 200)
    assert.deepEqual(r.body, DEFAULTS)
    assert.equal((await call(null, 'GET', '/reminder-settings')).status, 401)
    assert.equal((await call(null, 'GET', '/notifications/reads')).status, 401)
  })

  await check('AC-10 saving validates ranges, and a save is a full replace', async () => {
    for (const bad of [
      { leadMinutes: 4 },
      { leadMinutes: 721 },
      { flightLeadMinutes: 14 },
      { flightLeadMinutes: 1441 },
      { morningTime: '04:59' },
      { morningTime: '11:01' },
      { leadMinutes: 30.5 },
    ]) {
      assert.equal(
        (await call(OWNER, 'PUT', '/reminder-settings', { ...DEFAULTS, ...bad })).status,
        400,
        JSON.stringify(bad),
      )
    }
    const saved = { ...DEFAULTS, leadMinutes: 45, morningTime: '08:15', leaveBy: false }
    const r = await call(OWNER, 'PUT', '/reminder-settings', saved)
    assert.equal(r.status, 200)
    assert.deepEqual(r.body, saved)
    assert.deepEqual((await call(OWNER, 'GET', '/reminder-settings')).body, saved)
    // Someone else is untouched.
    assert.deepEqual((await call(EDITOR, 'GET', '/reminder-settings')).body, DEFAULTS)
  })

  await check(
    'AC-11, AC-14 muting needs membership (404), unmuting always works, and a stale full save drops foreign ids',
    async () => {
      assert.equal((await call(STRANGER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: true })).status, 404)
      assert.equal((await call(OWNER, 'PUT', `/reminder-settings/muted/${uuidv7()}`, { muted: true })).status, 404)
      assert.equal((await call(OWNER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: 'yes' })).status, 400)
      const muted = await call(OWNER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: true })
      assert.equal(muted.status, 200)
      assert.deepEqual(muted.body.mutedTripIds, [tripId])
      // Muting twice changes nothing; the other settings stay.
      const again = await call(OWNER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: true })
      assert.deepEqual(again.body.mutedTripIds, [tripId])
      assert.equal(again.body.leadMinutes, 45)
      // Another member is unaffected.
      assert.deepEqual((await call(EDITOR, 'GET', '/reminder-settings')).body.mutedTripIds, [])
      // A save whose muted list holds a trip the person is not in keeps only theirs.
      const foreign = uuidv7()
      const put = await call(OWNER, 'PUT', '/reminder-settings', { ...again.body, mutedTripIds: [tripId, foreign] })
      assert.equal(put.status, 200)
      assert.deepEqual(put.body.mutedTripIds, [tripId])
      const unmuted = await call(OWNER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: false })
      assert.deepEqual(unmuted.body.mutedTripIds, [])
      // Unmuting a trip you were never in is fine.
      assert.equal((await call(STRANGER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: false })).status, 200)
    },
  )

  await check(
    'AC-8, AC-14 reads: a post is idempotent, per trip, 404 for a non member, and only your own are listed',
    async () => {
      const a = key('beforeItem', 'a')
      const b = key('beforeItem', 'b')
      const body = {
        tripId,
        reads: [
          { type: 'beforeItem', dedupeKey: a },
          { type: 'beforeItem', dedupeKey: b },
        ],
      }
      assert.equal((await call(OWNER, 'POST', '/notifications/reads', body)).status, 200)
      // Sending it again changes nothing.
      assert.equal((await call(OWNER, 'POST', '/notifications/reads', body)).status, 200)
      assert.equal(await notificationReads.countDocuments({ ownerId: OWNER }), 2)
      assert.deepEqual(await readsOf(OWNER), [a, b].sort())
      // The same keys read by someone else are their own rows.
      assert.equal(
        (await call(EDITOR, 'POST', '/notifications/reads', { tripId, reads: [{ type: 'beforeItem', dedupeKey: a }] }))
          .status,
        200,
      )
      assert.deepEqual(await readsOf(EDITOR), [a])
      // A non member, and a trip that does not exist, both get 404 and write nothing.
      assert.equal((await call(STRANGER, 'POST', '/notifications/reads', body)).status, 404)
      assert.equal((await call(OWNER, 'POST', '/notifications/reads', { ...body, tripId: uuidv7() })).status, 404)
      assert.equal(await notificationReads.countDocuments({ ownerId: STRANGER }), 0)
      assert.deepEqual(await readsOf(STRANGER), [])
    },
  )

  await check('AC-8 bad read requests are refused', async () => {
    const ok = { type: 'beforeItem', dedupeKey: key('beforeItem', 'z') }
    assert.equal((await call(OWNER, 'POST', '/notifications/reads', { tripId, reads: [] })).status, 400)
    assert.equal(
      (
        await call(OWNER, 'POST', '/notifications/reads', {
          tripId,
          reads: [{ type: 'leaveBy', dedupeKey: ok.dedupeKey }],
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await call(OWNER, 'POST', '/notifications/reads', {
          tripId,
          reads: Array.from({ length: 101 }, (_, i) => ({
            type: 'beforeItem',
            dedupeKey: key('beforeItem', String(i)),
          })),
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await call(OWNER, 'POST', '/notifications/reads', {
          tripId,
          reads: [{ type: 'beforeItem', dedupeKey: `beforeItem:${'x'.repeat(200)}` }],
        })
      ).status,
      400,
    )
    assert.equal((await call(OWNER, 'GET', '/notifications/reads?since=yesterday')).status, 400)
  })

  await check('AC-8 the list holds the last 48 hours, newest first, and since cannot reach further back', async () => {
    const old = key('beforeItem', 'old', '2026-01-01T04:30:00.000Z')
    await notificationReads.insertOne({
      _id: uuidv7(),
      ownerId: OWNER,
      tripId,
      type: 'beforeItem',
      dedupeKey: old,
      data: {},
      createdAt: '2026-01-01T04:30:00.000Z',
      readAt: '2026-01-01T04:30:00.000Z',
      expiresAt: new Date(Date.now() + 86_400_000),
    })
    assert.ok(!(await readsOf(OWNER)).includes(old))
    const wide = await call(OWNER, 'GET', '/notifications/reads?since=2020-01-01T00:00:00.000Z')
    assert.ok(!wide.body.reads.some((r: { dedupeKey: string }) => r.dedupeKey === old))
    const times = wide.body.reads.map((r: { readAt: string }) => r.readAt)
    assert.deepEqual(times, [...times].sort().reverse())
  })

  await check('AC-12 travel time is stored on items and bookings, validated, and clearable', async () => {
    const itemId = uuidv7()
    const bookingId = uuidv7()
    const item = await call(EDITOR, 'POST', `${base}/items`, {
      id: itemId,
      title: 'Fort walk',
      startDay: '2026-12-21',
      startTime: '10:30',
      travelMinutes: 45,
    })
    assert.equal(item.status, 201)
    assert.equal(item.body.travelMinutes, 45)
    assert.equal((await call(EDITOR, 'PATCH', `${base}/items/${itemId}`, { travelMinutes: 0 })).status, 400)
    assert.equal((await call(EDITOR, 'PATCH', `${base}/items/${itemId}`, { travelMinutes: 721 })).status, 400)
    assert.equal((await call(EDITOR, 'PATCH', `${base}/items/${itemId}`, { travelMinutes: 12.5 })).status, 400)
    assert.equal((await call(EDITOR, 'PATCH', `${base}/items/${itemId}`, { travelMinutes: 60 })).body.travelMinutes, 60)
    assert.equal(
      (await call(EDITOR, 'PATCH', `${base}/items/${itemId}`, { travelMinutes: null })).body.travelMinutes,
      null,
    )
    const noTravel = await call(EDITOR, 'POST', `${base}/items`, {
      id: uuidv7(),
      title: 'Lunch',
      startDay: '2026-12-21',
    })
    assert.equal(noTravel.body.travelMinutes, null)

    const booking = await call(EDITOR, 'POST', `${base}/bookings`, {
      id: bookingId,
      type: 'train',
      title: 'Train',
      startDay: '2026-12-21',
      startTime: '06:40',
      travelMinutes: 30,
    })
    assert.equal(booking.status, 201)
    assert.equal(booking.body.travelMinutes, 30)
    assert.equal((await call(EDITOR, 'PATCH', `${base}/bookings/${bookingId}`, { travelMinutes: 721 })).status, 400)
    assert.equal(
      (await call(EDITOR, 'PATCH', `${base}/bookings/${bookingId}`, { travelMinutes: null })).body.travelMinutes,
      null,
    )
    // It shows to the whole group.
    const listed = await call(OWNER, 'GET', `${base}/items`)
    assert.equal(listed.body.find((i: { id: string }) => i.id === itemId).travelMinutes, null)
  })

  await check(
    'AC-14 leaving a trip deletes your reads for it and takes it off your muted list; others keep theirs',
    async () => {
      const k = key('beforeItem', 'leave-check')
      await call(OWNER, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: true })
      await call(EDITOR, 'PUT', `/reminder-settings/muted/${tripId}`, { muted: true })
      await call(EDITOR, 'POST', '/notifications/reads', { tripId, reads: [{ type: 'beforeItem', dedupeKey: k }] })
      await call(OWNER, 'POST', '/notifications/reads', { tripId, reads: [{ type: 'beforeItem', dedupeKey: k }] })
      assert.equal((await call(EDITOR, 'POST', `${base}/leave`)).status, 204)
      assert.equal(await notificationReads.countDocuments({ ownerId: EDITOR, tripId }), 0)
      assert.deepEqual((await call(EDITOR, 'GET', '/reminder-settings')).body.mutedTripIds, [])
      assert.equal((await notificationReads.countDocuments({ ownerId: OWNER, tripId })) > 0, true)
      assert.deepEqual((await call(OWNER, 'GET', '/reminder-settings')).body.mutedTripIds, [tripId])
      // After leaving, a read for that trip is refused.
      assert.equal(
        (await call(EDITOR, 'POST', '/notifications/reads', { tripId, reads: [{ type: 'beforeItem', dedupeKey: k }] }))
          .status,
        404,
      )
    },
  )

  await check('AC-14 being removed does the same', async () => {
    const t2 = uuidv7()
    const tok = await mk(t2, 'Removal')
    await call(EDITOR, 'POST', `/invites/${tok}/join`)
    await call(EDITOR, 'PUT', `/reminder-settings/muted/${t2}`, { muted: true })
    await call(EDITOR, 'POST', '/notifications/reads', {
      tripId: t2,
      reads: [{ type: 'morning', dedupeKey: `morning:${t2}:2026-12-21:2026-12-21T01:30:00.000Z` }],
    })
    assert.equal((await call(OWNER, 'DELETE', `/trips/${t2}/members/${EDITOR}`)).status, 200)
    assert.equal(await notificationReads.countDocuments({ ownerId: EDITOR, tripId: t2 }), 0)
    assert.ok(!(await call(EDITOR, 'GET', '/reminder-settings')).body.mutedTripIds.includes(t2))
  })

  await check(
    "AC-14 deleting a trip deletes everyone's reads for it and takes it off everyone's muted list",
    async () => {
      const t3 = uuidv7()
      const tok = await mk(t3, 'Doomed')
      await call(EDITOR, 'POST', `/invites/${tok}/join`)
      for (const who of [OWNER, EDITOR]) {
        await call(who, 'PUT', `/reminder-settings/muted/${t3}`, { muted: true })
        await call(who, 'POST', '/notifications/reads', {
          tripId: t3,
          reads: [{ type: 'morning', dedupeKey: `morning:${t3}:2026-12-21:2026-12-21T01:30:00.000Z` }],
        })
      }
      assert.equal(await notificationReads.countDocuments({ tripId: t3 }), 2)
      assert.equal((await call(OWNER, 'DELETE', `/trips/${t3}`)).status, 204)
      assert.equal(await notificationReads.countDocuments({ tripId: t3 }), 0)
      assert.equal(await reminderSettings.countDocuments({ mutedTripIds: t3 }), 0)
      assert.equal(await trips.countDocuments({ _id: t3 }), 0)
    },
  )

  await check('the indexes are in place: one row per owner and key, and a date to expire on', async () => {
    const idx = await db.collection('notifications').indexes()
    assert.ok(idx.some((i) => i.name === 'ownerId_dedupeKey' && i.unique === true))
    assert.ok(idx.some((i) => i.name === 'expiresAt_ttl' && i.expireAfterSeconds === 0))
    assert.ok(idx.some((i) => i.name === 'ownerId_readAt'))
    assert.ok(idx.some((i) => i.name === 'tripId'))
  })

  console.log(`All ${passed} reminder checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
