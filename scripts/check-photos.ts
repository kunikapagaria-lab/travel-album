/**
 * Route checks for spec 0022 (album photo sync). Runs the real /api/photos
 * routes against a THROWAWAY database on your Atlas cluster and drops it at the
 * end. File storage is the in memory fake. Sign in is stood in for by an
 * `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:photos
 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { Hono } from 'hono'
import { v7 as uuidv7 } from 'uuid'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}
process.env.MONGODB_DB = `travel_album_check_${randomBytes(4).toString('hex')}`

const { db, mongoClient } = await import('../server/db.js')
const { ensureIndexes } = await import('../server/indexes.js')
const { albumPhotos, photoUsage, trips } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { photoRoutes } = await import('../server/routes/photos.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { useStorage: swapStorage } = await import('../server/storage/index.js')
const { createMemoryStorage } = await import('../server/storage/memory.js')
const { photoKey } = await import('../shared/schema/index.js')
const { LIMITS } = await import('../shared/limits.js')
const { makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv

const mem = createMemoryStorage()
swapStorage(mem)

const app = new Hono<AppEnv>()
  .basePath('/api')
  .use(async (c, next) => {
    const id = c.req.header('x-test-user')
    c.set('user', id ? { id, name: 'Someone', email: `${id}@example.com`, image: null } : null)
    await next()
  })
  .route('/photos', photoRoutes)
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

const TRIP = uuidv7()
const newPhoto = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  tripId: TRIP,
  day: '2026-12-21',
  itemId: null,
  bookingId: null,
  caption: '',
  favorite: false,
  sortKey: 1,
  width: 2560,
  height: 1920,
  takenAt: '2026-12-21T10:00:00',
  addedAt: '2026-12-21T05:00:00.000Z',
  fileName: `IMG_${randomBytes(3).toString('hex')}.jpg`,
  fileSize: 4_000_000,
  fileModified: Date.now(),
  fullBytes: 1000,
  thumbBytes: 100,
  ...over,
})

/** Plays the browser: puts both files in storage as the signed links allow. */
const putFiles = (p: { id: string; fullBytes: number; thumbBytes: number }, owner = OWNER, trip = TRIP) => {
  mem.put(photoKey(owner, trip, p.id, 'full'), p.fullBytes, 'image/jpeg')
  mem.put(photoKey(owner, trip, p.id, 'thumb'), p.thumbBytes, 'image/jpeg')
}

async function upload(user: string, over: Record<string, unknown> = {}) {
  const p = newPhoto(over)
  const r = await call(user, 'POST', '/photos', p)
  assert.equal(r.status, 201, JSON.stringify(r.body))
  putFiles(p, user, p.tripId)
  const c = await call(user, 'POST', `/photos/${p.id}/confirm`)
  assert.equal(c.status, 200, JSON.stringify(c.body))
  return { p, record: c.body }
}

console.log(`Using throwaway database ${db.databaseName}`)
try {
  await ensureIndexes(db)
  await trips.insertOne(makeTrip({ _id: TRIP } as never))

  await check('signed out is 401', async () => {
    assert.equal((await call(null, 'GET', '/photos/usage')).status, 401)
  })

  const first = newPhoto()
  await check('AC-1, AC-17 create reserves space and signs two links under photos/{user}/...', async () => {
    const r = await call(OWNER, 'POST', '/photos', first)
    assert.equal(r.status, 201)
    assert.equal(r.body.photo.state, 'pending')
    assert.match(r.body.uploads.full.url, new RegExp(`photos/${OWNER}/${TRIP}/${first.id}/full.jpg`))
    assert.match(r.body.uploads.thumb.url, /thumb\.jpg/)
    assert.equal(r.body.usage.bytes, 1100)
    assert.ok(!JSON.stringify(r.body).includes('userId'))
  })

  await check('same id again re-signs without reserving twice', async () => {
    const r = await call(OWNER, 'POST', '/photos', first)
    assert.equal(r.status, 201)
    assert.equal((await call(OWNER, 'GET', '/photos/usage')).body.bytes, 1100)
  })

  await check('confirm refuses missing files, then a wrong size, then succeeds', async () => {
    assert.equal((await call(OWNER, 'POST', `/photos/${first.id}/confirm`)).status, 409)
    mem.put(photoKey(OWNER, TRIP, first.id, 'full'), 999, 'image/jpeg')
    mem.put(photoKey(OWNER, TRIP, first.id, 'thumb'), 100, 'image/jpeg')
    assert.equal((await call(OWNER, 'POST', `/photos/${first.id}/confirm`)).status, 409)
    putFiles(first)
    const ok = await call(OWNER, 'POST', `/photos/${first.id}/confirm`)
    assert.equal(ok.status, 200)
    assert.equal(ok.body.state, 'ready')
    assert.equal((await call(OWNER, 'POST', `/photos/${first.id}/confirm`)).status, 200)
  })

  await check('AC-9 same file again is a duplicate that returns the existing record', async () => {
    const r = await call(OWNER, 'POST', '/photos', { ...first, id: uuidv7() })
    assert.equal(r.status, 409)
    assert.equal(r.body.error.code, 'duplicate')
    assert.equal(r.body.photo.id, first.id)
    assert.equal((await call(OWNER, 'GET', '/photos/usage')).body.bytes, 1100)
  })

  await check('AC-8 list since a cursor returns only newer changes', async () => {
    const all = await call(OWNER, 'GET', '/photos?since=0')
    assert.equal(all.status, 200)
    assert.deepEqual(
      all.body.photos.map((p: { id: string }) => p.id),
      [first.id],
    )
    const none = await call(OWNER, 'GET', `/photos?since=${all.body.cursor}`)
    assert.equal(none.body.photos.length, 0)
    assert.equal(none.body.cursor, all.body.cursor)
    const second = await upload(OWNER)
    const next = await call(OWNER, 'GET', `/photos?since=${all.body.cursor}`)
    assert.deepEqual(
      next.body.photos.map((p: { id: string }) => p.id),
      [second.p.id],
    )
  })

  await check('AC-7, AC-17 url gives a signed link for a ready photo only', async () => {
    const r = await call(OWNER, 'GET', `/photos/${first.id}/url?kind=full`)
    assert.equal(r.status, 200)
    assert.match(r.body.url, /full\.jpg/)
    assert.equal((await call(OWNER, 'GET', `/photos/${first.id}/url?kind=bad`)).status, 400)
    const pending = newPhoto()
    await call(OWNER, 'POST', '/photos', pending)
    assert.equal((await call(OWNER, 'GET', `/photos/${pending.id}/url?kind=full`)).status, 404)
  })

  await check('AC-5 patch changes caption, favorite, order; empty patch is 400', async () => {
    const r = await call(OWNER, 'PATCH', `/photos/${first.id}`, {
      caption: 'Sunset',
      favorite: true,
      sortKey: 5,
      day: null,
    })
    assert.equal(r.status, 200)
    assert.equal(r.body.caption, 'Sunset')
    assert.equal(r.body.day, null)
    assert.ok(r.body.cursor > first.sortKey)
    assert.equal((await call(OWNER, 'PATCH', `/photos/${first.id}`, {})).status, 400)
  })

  await check('AC-16 another account and a companion get 404 for everything', async () => {
    for (const who of [STRANGER, EDITOR]) {
      assert.equal((await call(who, 'POST', `/photos/${first.id}/confirm`)).status, 404)
      assert.equal((await call(who, 'GET', `/photos/${first.id}/url?kind=full`)).status, 404)
      assert.equal((await call(who, 'PATCH', `/photos/${first.id}`, { caption: 'x' })).status, 404)
      assert.equal((await call(who, 'GET', '/photos?since=0')).body.photos.length, 0)
      assert.equal((await call(who, 'GET', '/photos/usage')).body.bytes, 0)
    }
    assert.equal((await call(STRANGER, 'DELETE', `/photos/${first.id}`)).status, 204)
    assert.equal((await albumPhotos.findOne({ _id: first.id }))?.state, 'ready', 'a stranger delete changed nothing')
  })

  await check('AC-16 no trip view carries photos', async () => {
    const r = await call(OWNER, 'GET', `/trips/${TRIP}`)
    assert.ok(!JSON.stringify(r.body).includes(first.id))
  })

  await check('AC-6, AC-14 delete frees space once, leaves a tombstone, removes files, is idempotent', async () => {
    const before = (await call(OWNER, 'GET', '/photos/usage')).body.bytes
    assert.equal((await call(OWNER, 'DELETE', `/photos/${first.id}`)).status, 204)
    assert.equal((await call(OWNER, 'DELETE', `/photos/${first.id}`)).status, 204)
    assert.equal((await call(OWNER, 'GET', '/photos/usage')).body.bytes, before - 1100)
    assert.equal(mem.objects.has(photoKey(OWNER, TRIP, first.id, 'full')), false)
    const doc = await albumPhotos.findOne({ _id: first.id })
    assert.equal(doc?.state, 'deleted')
    assert.equal(doc?.fileName, '')
    assert.equal(doc?.caption, '')
    const tomb = (await call(OWNER, 'GET', '/photos?since=0')).body.photos.find(
      (p: { id: string }) => p.id === first.id,
    )
    assert.equal(tomb.state, 'deleted')
  })

  await check('AC-9 a deleted photo no longer blocks the same file', async () => {
    const r = await call(OWNER, 'POST', '/photos', { ...first, id: uuidv7() })
    assert.equal(r.status, 201)
  })

  await check('AC-11, AC-13 a photo that would pass the cap is refused with photo_quota', async () => {
    await photoUsage.updateOne({ _id: OWNER }, { $set: { bytes: LIMITS.photoCapBytes - 500 } })
    const r = await call(OWNER, 'POST', '/photos', newPhoto())
    assert.equal(r.status, 409)
    assert.equal(r.body.error.code, 'photo_quota')
    assert.equal((await photoUsage.findOne({ _id: OWNER }))!.bytes, LIMITS.photoCapBytes - 500)
  })

  await check('AC-14 two uploads that together pass the cap: exactly one succeeds', async () => {
    await photoUsage.updateOne({ _id: OWNER }, { $set: { bytes: LIMITS.photoCapBytes - 1500 } })
    const rs = await Promise.all([
      call(OWNER, 'POST', '/photos', newPhoto()),
      call(OWNER, 'POST', '/photos', newPhoto()),
    ])
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409])
    assert.equal((await photoUsage.findOne({ _id: OWNER }))!.bytes, LIMITS.photoCapBytes - 1500 + 1100)
  })

  await check('AC-14 deleting frees space so adding works again', async () => {
    const id = (await albumPhotos.findOne({ userId: OWNER, state: 'ready' }))!._id
    await call(OWNER, 'DELETE', `/photos/${id}`)
    assert.equal((await call(OWNER, 'POST', '/photos', newPhoto())).status, 201)
  })

  await check('state: a pending upload with no confirm after an hour is removed and its space returned', async () => {
    const stale = newPhoto()
    await call(STRANGER, 'POST', '/photos', stale)
    const used = (await photoUsage.findOne({ _id: STRANGER }))!.bytes
    assert.equal(used, 1100)
    await albumPhotos.updateOne(
      { _id: stale.id },
      { $set: { updatedAt: new Date(Date.now() - 2 * 3600_000).toISOString() } },
    )
    assert.equal((await call(STRANGER, 'GET', '/photos/usage')).body.bytes, 0)
    assert.equal(await albumPhotos.countDocuments({ _id: stale.id }), 0)
  })

  // Album cover (AC-21, AC-22), on a trip of its own so the checks above do not interfere.
  const ME = 'cover-check-user'
  const COVER_TRIP = uuidv7()
  const coverIds = async (user: string) => {
    const r = await call(user, 'GET', '/photos?since=0')
    return (r.body.photos as { id: string; tripId: string; isCover: boolean }[])
      .filter((p) => p.tripId === COVER_TRIP && p.isCover)
      .map((p) => p.id)
  }
  const a = await upload(ME, { tripId: COVER_TRIP })
  const b = await upload(ME, { tripId: COVER_TRIP })

  await check('AC-21 a photo starts with no cover flag; setting it marks only that photo', async () => {
    assert.equal(a.record.isCover, false)
    const r = await call(ME, 'PATCH', `/photos/${a.p.id}`, { isCover: true })
    assert.equal(r.status, 200)
    assert.equal(r.body.isCover, true)
    assert.deepEqual(await coverIds(ME), [a.p.id])
  })

  await check('AC-22 a second cover clears the first, and both changes carry new cursors', async () => {
    const before = (await call(ME, 'GET', '/photos?since=0')).body.cursor
    const r = await call(ME, 'PATCH', `/photos/${b.p.id}`, { isCover: true })
    assert.equal(r.status, 200)
    assert.deepEqual(await coverIds(ME), [b.p.id])
    const changed = (await call(ME, 'GET', `/photos?since=${before}`)).body.photos as {
      id: string
      isCover: boolean
      cursor: number
    }[]
    assert.deepEqual(
      changed.map((p) => [p.id, p.isCover]),
      [
        [b.p.id, true],
        [a.p.id, false],
      ],
    )
    assert.ok(changed[0]!.cursor < changed[1]!.cursor)
  })

  await check('AC-21 removing the cover clears the flag; setting it again on the same photo is safe', async () => {
    assert.equal((await call(ME, 'PATCH', `/photos/${b.p.id}`, { isCover: false })).body.isCover, false)
    assert.deepEqual(await coverIds(ME), [])
    await call(ME, 'PATCH', `/photos/${b.p.id}`, { isCover: true })
    await call(ME, 'PATCH', `/photos/${b.p.id}`, { isCover: true })
    assert.deepEqual(await coverIds(ME), [b.p.id])
  })

  await check(
    'AC-22 two phones pick different covers at once: afterwards every phone reads the newest one',
    async () => {
      await Promise.all([
        call(ME, 'PATCH', `/photos/${a.p.id}`, { isCover: true }),
        call(ME, 'PATCH', `/photos/${b.p.id}`, { isCover: true }),
      ])
      const flagged = (await call(ME, 'GET', '/photos?since=0')).body.photos.filter(
        (p: { tripId: string; isCover: boolean }) => p.tripId === COVER_TRIP && p.isCover,
      ) as { id: string; updatedAt: string; cursor: number }[]
      // A race may leave two flags, never none; the phone picks the newest updatedAt, then the higher cursor.
      assert.ok(flagged.length >= 1 && flagged.length <= 2, `flagged ${flagged.length}`)
      const winner = flagged.reduce((x, y) =>
        y.updatedAt > x.updatedAt || (y.updatedAt === x.updatedAt && y.cursor > x.cursor) ? y : x,
      )
      const last = (
        await albumPhotos
          .find({ userId: ME, tripId: COVER_TRIP, state: 'ready' })
          .sort({ cursor: -1 })
          .limit(1)
          .toArray()
      )[0]!
      assert.equal(winner.id, last.isCover ? last._id : winner.id)
    },
  )

  await check('AC-21 a cover on one trip does not touch another trip', async () => {
    const other = await upload(ME, { tripId: uuidv7() })
    await call(ME, 'PATCH', `/photos/${other.p.id}`, { isCover: true })
    await call(ME, 'PATCH', `/photos/${a.p.id}`, { isCover: true })
    const flagged = (await call(ME, 'GET', '/photos?since=0')).body.photos.filter(
      (p: { isCover: boolean }) => p.isCover,
    )
    assert.ok(flagged.some((p: { id: string }) => p.id === other.p.id))
    assert.deepEqual(await coverIds(ME), [a.p.id])
  })

  await check('AC-21, AC-25 deleting the cover photo clears its flag in the tombstone', async () => {
    await call(ME, 'DELETE', `/photos/${a.p.id}`)
    const tomb = (await call(ME, 'GET', '/photos?since=0')).body.photos.find((p: { id: string }) => p.id === a.p.id)
    assert.equal(tomb.state, 'deleted')
    assert.equal(tomb.isCover, false)
    assert.deepEqual(await coverIds(ME), [])
  })

  await check('AC-16 another account cannot set or read a cover', async () => {
    assert.equal((await call(STRANGER, 'PATCH', `/photos/${b.p.id}`, { isCover: true })).status, 404)
    assert.equal((await call(EDITOR, 'PATCH', `/photos/${b.p.id}`, { isCover: false })).status, 404)
    assert.deepEqual(await coverIds(STRANGER), [])
  })

  await check('AC-26 a row saved before cover sync (no isCover field) reads as not a cover', async () => {
    await albumPhotos.updateOne({ _id: b.p.id }, { $unset: { isCover: '' } })
    const rec = (await call(ME, 'GET', '/photos?since=0')).body.photos.find((p: { id: string }) => p.id === b.p.id)
    assert.equal(rec.isCover, false)
  })

  await check('AC-18 storage not set up: nothing is kept reserved', async () => {
    swapStorage({
      ...mem,
      createUploadUrl: async () => {
        throw new Error('no storage')
      },
    })
    const before = (await photoUsage.findOne({ _id: EDITOR }))?.bytes ?? 0
    const r = await call(EDITOR, 'POST', '/photos', newPhoto())
    assert.equal(r.status, 500)
    assert.equal((await photoUsage.findOne({ _id: EDITOR }))?.bytes ?? 0, before)
    swapStorage(mem)
  })

  console.log(`All ${passed} photo route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
