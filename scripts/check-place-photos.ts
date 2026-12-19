/**
 * Route checks for spec 0008, slice 1 (AC-11, AC-13, AC-18, AC-23). Runs the
 * real place photo and trip routes against a THROWAWAY database on your Atlas
 * cluster (travel_album_check_<random>) and drops it at the end. Unsplash is
 * replaced by an in memory fake, so this needs no key and makes no web calls.
 * Sign in is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:place-photos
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
const { placePhotoRoutes } = await import('../server/routes/place-photos.js')
const { setPhotoSource, PhotoSourceError } = await import('../server/photos/index.js')
const { placePhotos } = await import('../server/photos/place-photos.js')
const { OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv
type PhotoRef = import('../shared/schema/index.js').PhotoRef
type PhotoSource = import('../server/photos/index.js').PhotoSource

const NAMES: Record<string, string> = { [OWNER]: 'Asha', [EDITOR]: 'Ravi', [STRANGER]: 'Meera' }

const ref = (id: string, place: string): PhotoRef => ({
  provider: 'unsplash',
  photoId: id,
  baseUrl: `https://images.unsplash.com/photo-${id}?ixid=x`,
  color: '#335577',
  width: 4000,
  height: 3000,
  alt: `a view of ${place}`,
  place,
  credit: {
    name: 'Some One',
    profileUrl: 'https://unsplash.com/@someone',
    photoUrl: `https://unsplash.com/photos/${id}`,
  },
  downloadLocation: `https://api.unsplash.com/photos/${id}/download`,
})

/** The fake Unsplash: counts calls, fails for "Broken", knows one photo outside any search. */
const calls = { search: 0, get: 0, track: 0 }
let failing = false
const fake: PhotoSource = {
  async searchPhotos(place) {
    calls.search++
    if (failing || place.startsWith('Broken')) throw new PhotoSourceError('fake outage')
    return [1, 2, 3].map((n) => ref(`${place.replace(/\W+/g, '').toLowerCase()}${n}`, place))
  },
  async getPhoto(id, place) {
    calls.get++
    return id === 'remote1' ? ref('remote1', place) : null
  },
  async trackDownload() {
    calls.track++
  },
}

const app = new Hono<AppEnv>()
  .basePath('/api')
  .use(async (c, next) => {
    const id = c.req.header('x-test-user')
    c.set('user', id ? { id, name: NAMES[id] ?? 'Someone', email: `${id}@example.com`, image: null } : null)
    await next()
  })
  .route('/trips', tripRoutes)
  .route('/invites', inviteRoutes)
  .route('/place-photos', placePhotoRoutes)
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
const photosFor = (user: string | null, place: string) =>
  call(user, 'GET', `/place-photos?place=${encodeURIComponent(place)}`)

let passed = 0
async function check(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ok  ${name}`)
}

const newTrip = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  name: 'Kerala',
  destinations: ['Kerala, India', 'Goa, India'],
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
  setPhotoSource(fake)

  await check('AC-18 signed out gets 401; a bad place gets 400', async () => {
    assert.equal((await photosFor(null, 'Kerala, India')).status, 401)
    assert.equal((await call(OWNER, 'GET', '/place-photos')).status, 400)
  })

  await check('AC-18 photos come back without downloadLocation', async () => {
    const r = await photosFor(OWNER, 'Kerala, India')
    assert.equal(r.status, 200)
    assert.equal(r.body.status, 'ok')
    assert.equal(r.body.photos.length, 3)
    assert.ok(!('downloadLocation' in r.body.photos[0]))
  })

  await check('AC-18 one Unsplash search per place, whatever the spacing and case', async () => {
    const before = calls.search
    await photosFor(OWNER, ' kerala,  india ')
    await photosFor(EDITOR, 'KERALA, India')
    assert.equal(calls.search, before)
    assert.equal(await placePhotos.countDocuments({ _id: 'kerala, india' }), 1)
  })

  await check('AC-23 Unsplash failing: a stale cached answer is served, else unavailable', async () => {
    await placePhotos.updateOne({ _id: 'kerala, india' }, { $set: { fetchedAt: new Date('2020-01-01') } })
    failing = true
    const stale = await photosFor(OWNER, 'Kerala, India')
    assert.equal(stale.body.status, 'ok')
    assert.equal(stale.body.photos.length, 3)
    const none = await photosFor(OWNER, 'Broken, Nowhere')
    assert.deepEqual(none.body, { status: 'unavailable', photos: [] })
    failing = false
  })

  await check('AC-23 no key: unavailable, and a trip is still created (photo dropped)', async () => {
    setPhotoSource(null)
    assert.deepEqual((await photosFor(OWNER, 'Somewhere, New')).body, { status: 'unavailable', photos: [] })
    const r = await call(OWNER, 'POST', '/trips', newTrip({ coverPhoto: { place: 'Goa, India', photoId: 'nothing' } }))
    assert.equal(r.status, 201)
    assert.equal(r.body.coverPhoto, null)
    assert.equal(r.body.coverPhotoDropped, true)
    setPhotoSource(fake)
  })

  const input = newTrip({ currency: 'EUR', coverPhoto: { place: 'Kerala, India', photoId: 'keralaindia2' } })
  await check('AC-21 create with a picked photo and a currency; the server builds the photo', async () => {
    const trackedBefore = calls.track
    const r = await call(OWNER, 'POST', '/trips', input)
    assert.equal(r.status, 201)
    assert.equal(r.body.currency, 'EUR')
    assert.equal(r.body.coverPhoto.photoId, 'keralaindia2')
    assert.equal(r.body.coverPhoto.place, 'Kerala, India')
    assert.ok(r.body.coverPhoto.baseUrl.startsWith('https://images.unsplash.com/'))
    assert.ok(!('downloadLocation' in r.body.coverPhoto))
    // The download ping runs in the background; give it a tick.
    await new Promise((res) => setTimeout(res, 10))
    assert.equal(calls.track, trackedBefore + 1)
    const stored = await trips.findOne({ _id: input.id })
    assert.equal(stored?.coverPhoto?.photoId, 'keralaindia2')
  })

  await check('AC-11 the photo shows on the cards and the public invite preview', async () => {
    const cards = (await call(OWNER, 'GET', '/trips')).body as { id: string; coverPhoto: { photoId: string } | null }[]
    assert.equal(cards.find((c) => c.id === input.id)?.coverPhoto?.photoId, 'keralaindia2')
    const token = (await trips.findOne({ _id: input.id }))!.inviteToken!
    const preview = await call(null, 'GET', `/invites/${token}`)
    assert.equal(preview.body.coverPhoto.photoId, 'keralaindia2')
  })

  await check('AC-13 forgery: an unknown photo id or a place not on the trip is 400', async () => {
    const unknown = await call(OWNER, 'PATCH', `/trips/${input.id}`, {
      coverPhoto: { place: 'Goa, India', photoId: 'made-up' },
    })
    assert.equal(unknown.status, 400)
    const wrongPlace = await call(OWNER, 'PATCH', `/trips/${input.id}`, {
      coverPhoto: { place: 'Paris, France', photoId: 'keralaindia1' },
    })
    assert.equal(wrongPlace.status, 400)
  })

  await check('AC-13 a photo outside the cache is looked up by id', async () => {
    const r = await call(OWNER, 'PATCH', `/trips/${input.id}`, {
      coverPhoto: { place: 'Goa, India', photoId: 'remote1' },
    })
    assert.equal(r.status, 200)
    assert.equal(r.body.coverPhoto.photoId, 'remote1')
  })

  await check('AC-13 permissions: a stranger gets 403; an editor may change it; null clears it', async () => {
    assert.equal((await call(STRANGER, 'PATCH', `/trips/${input.id}`, { coverPhoto: null })).status, 403)
    await trips.updateOne(
      { _id: input.id },
      { $push: { members: { userId: EDITOR, role: 'editor', joinedAt: new Date().toISOString() } } },
    )
    const r = await call(EDITOR, 'PATCH', `/trips/${input.id}`, { coverPhoto: null })
    assert.equal(r.status, 200)
    assert.equal(r.body.coverPhoto, null)
  })

  await check('AC-14 a trip made before spec 0008 (no coverPhoto field) still loads', async () => {
    const old = newTrip()
    assert.equal((await call(OWNER, 'POST', '/trips', old)).status, 201)
    await trips.updateOne({ _id: old.id }, { $unset: { coverPhoto: '' } })
    const r = await call(OWNER, 'GET', `/trips/${old.id}`)
    assert.equal(r.status, 200)
    assert.equal(r.body.coverPhoto, null)
  })

  console.log(`All ${passed} place photo checks passed.`)
} finally {
  setPhotoSource(undefined)
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
