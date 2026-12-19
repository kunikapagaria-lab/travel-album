/**
 * Route checks for spec 0024 (AC-3 to AC-7, AC-11, AC-12, AC-15 to AC-19). Runs the
 * real share routes and the public route against a THROWAWAY database on your
 * Atlas cluster (travel_album_check_<random>) and drops it at the end. Sign in
 * is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:share
 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Hono } from 'hono'
import { ObjectId } from 'mongodb'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}
process.env.MONGODB_DB = `travel_album_check_${randomBytes(4).toString('hex')}`

const { db, mongoClient } = await import('../server/db.js')
const { ensureIndexes } = await import('../server/indexes.js')
const { bookings, items, sharedItineraries, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { isPublicPath } = await import('../server/guard.js')
const { publicRoutes } = await import('../server/routes/public.js')
const { sharePageRoutes } = await import('../server/routes/share-page.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { deleteTripCascade } = await import('../server/trips/cascade.js')
const { makeBooking, makeItem, makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
type AppEnv = import('../server/guard.js').AppEnv

const NAMES: Record<string, string> = { [OWNER]: 'Asha', [EDITOR]: 'Ravi', [STRANGER]: 'Meera' }

// The page route reads the app's index.html from its own site; here that is the file on disk.
globalThis.fetch = async () => new Response(readFileSync('index.html', 'utf8'))

const page = new Hono<AppEnv>().route('/', sharePageRoutes)
const app = new Hono<AppEnv>()
  .basePath('/api')
  .use(async (c, next) => {
    const id = c.req.header('x-test-user')
    c.set('user', id ? { id, name: NAMES[id] ?? 'Someone', email: `${id}@example.com`, image: null } : null)
    await next()
  })
  .route('/trips', tripRoutes)
  .route('/public', publicRoutes)
app.onError(handleError)
page.onError(handleError)

async function call(user: string | null, method: string, path: string, body?: unknown) {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null }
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
  const trip = makeTrip()
  const empty = makeTrip({ inviteToken: 'c'.repeat(43) })
  await trips.insertMany([trip, empty])
  const walk = makeItem(trip, { title: 'Tea garden walk' })
  const secret = makeItem(trip, {
    title: 'Surprise dinner',
    place: { name: 'Hidden Villa', address: '12 Private Road' },
  })
  const flight = makeBooking(trip)
  await items.insertMany([walk, secret])
  await bookings.insertOne(flight)
  const share = `/trips/${trip._id}/share`

  await check('AC-7 only the owner: an editor and a stranger get 403 on all four routes', async () => {
    for (const user of [EDITOR, STRANGER]) {
      assert.equal((await call(user, 'GET', share)).status, 403)
      assert.equal(
        (await call(user, 'PUT', share, { hiddenItemIds: [], hiddenBookingIds: [], showCosts: false })).status,
        403,
      )
      assert.equal((await call(user, 'POST', `${share}/publish`)).status, 403)
      assert.equal((await call(user, 'DELETE', `${share}/publish`)).status, 403)
    }
    assert.equal((await call(OWNER, 'GET', `/trips/${crypto.randomUUID()}/share`)).status, 404)
  })

  await check(
    'AC-1, AC-2 a new trip is a draft with a preview; choices are saved and unknown ids dropped',
    async () => {
      const r = await call(OWNER, 'GET', share)
      assert.equal(r.status, 200)
      assert.equal(r.body.state, 'draft')
      assert.equal(r.body.slug, null)
      assert.equal(r.body.showCosts, false)
      assert.ok(r.body.entryCount >= 3)
      const saved = await call(OWNER, 'PUT', share, {
        hiddenItemIds: [secret._id, crypto.randomUUID()],
        hiddenBookingIds: [],
        showCosts: false,
      })
      assert.equal(saved.status, 200)
      assert.deepEqual(saved.body.hiddenItemIds, [secret._id])
      assert.ok(!JSON.stringify(saved.body.preview).includes('Surprise dinner'))
    },
  )

  let slug = ''
  await check(
    'AC-3, AC-9 to AC-12, AC-15, AC-16 publish gives an address; visitors see only public fields',
    async () => {
      const r = await call(OWNER, 'POST', `${share}/publish`)
      assert.equal(r.status, 200)
      assert.equal(r.body.state, 'published')
      assert.match(r.body.slug, /^[A-Za-z0-9_-]{22}$/)
      assert.equal(r.body.changedSincePublish, false)
      slug = r.body.slug
      assert.equal(isPublicPath(`/api/public/itinerary/${slug}`), true)
      const pub = await call(null, 'GET', `/public/itinerary/${slug}`)
      assert.equal(pub.status, 200)
      assert.equal(pub.headers.get('cache-control'), 'public, max-age=60')
      assert.match(pub.headers.get('x-robots-tag') ?? '', /noindex/)
      assert.deepEqual(Object.keys(pub.body).sort(), ['publishedAt', 'snapshot'])
      for (const leak of [
        flight.reference,
        flight.seat,
        flight.price,
        flight.provider,
        '12 Private Villa Road',
        'Hidden Villa',
        'Surprise dinner',
        'Door code 4455',
        trip.inviteToken,
        OWNER,
        EDITOR,
        '1500.00',
      ]) {
        assert.ok(!pub.text.includes(String(leak)), `public page leaks ${leak}`)
      }
    },
  )

  await check('AC-4 a changed plan or changed choice shows as changed; Update keeps the address', async () => {
    await items.insertOne(makeItem(trip, { title: 'Spice market' }))
    const changed = await call(OWNER, 'GET', share)
    assert.equal(changed.body.changedSincePublish, true)
    const updated = await call(OWNER, 'POST', `${share}/publish`)
    assert.equal(updated.body.slug, slug)
    assert.equal(updated.body.changedSincePublish, false)
    assert.ok((await call(null, 'GET', `/public/itinerary/${slug}`)).text.includes('Spice market'))
    const costs = await call(OWNER, 'PUT', share, {
      hiddenItemIds: [secret._id],
      hiddenBookingIds: [],
      showCosts: true,
    })
    assert.equal(costs.body.changedSincePublish, true)
    await call(OWNER, 'PUT', share, { hiddenItemIds: [secret._id], hiddenBookingIds: [], showCosts: false })
  })

  await check('AC-19 two publishes at once leave one address', async () => {
    const [a, b] = await Promise.all([call(OWNER, 'POST', `${share}/publish`), call(OWNER, 'POST', `${share}/publish`)])
    assert.equal(a.body.slug, slug)
    assert.equal(b.body.slug, slug)
    assert.equal(await sharedItineraries.countDocuments({ tripId: trip._id }), 1)
  })

  await check('AC-5, AC-17 turn off kills the address; every miss is the same 404; a new address after', async () => {
    const off = await call(OWNER, 'DELETE', `${share}/publish`)
    assert.equal(off.status, 200)
    assert.equal(off.body.state, 'draft')
    assert.equal(off.body.slug, null)
    assert.deepEqual(off.body.hiddenItemIds, [secret._id])
    const gone = await call(null, 'GET', `/public/itinerary/${slug}`)
    assert.equal(gone.status, 404)
    const unknown = await call(null, 'GET', `/public/itinerary/${'z'.repeat(22)}`)
    const malformed = await call(null, 'GET', '/public/itinerary/nope')
    assert.equal(unknown.status, 404)
    assert.equal(malformed.status, 404)
    assert.deepEqual(unknown.body, gone.body)
    assert.deepEqual(malformed.body, gone.body)
    assert.equal((await call(OWNER, 'DELETE', `${share}/publish`)).status, 200)
    const again = await call(OWNER, 'POST', `${share}/publish`)
    assert.notEqual(again.body.slug, slug)
    slug = again.body.slug
  })

  await check(
    'AC-14, AC-15 the page route puts the trip in the head; an unknown address gets neutral tags and 404',
    async () => {
      const live = await page.request(`https://travel-album.test/s/${slug}`)
      assert.equal(live.status, 200)
      const html = await live.text()
      assert.ok(html.includes(`<title>${trip.name}</title>`))
      assert.ok(html.includes('property="og:title"'))
      assert.ok(html.includes('name="robots" content="noindex, nofollow"'))
      assert.match(live.headers.get('x-robots-tag') ?? '', /noindex/)
      assert.ok(!html.includes(OWNER))
      const gone = await page.request(`https://travel-album.test/s/${'z'.repeat(22)}`)
      assert.equal(gone.status, 404)
      const neutral = await gone.text()
      assert.ok(neutral.includes('<title>Trip Album</title>'))
      assert.ok(!neutral.includes(trip.name))
    },
  )

  await check('AC-6 nothing to share is 409', async () => {
    const r = await call(OWNER, 'POST', `/trips/${empty._id}/share/publish`)
    assert.equal(r.status, 409)
    assert.equal(r.body.error.message, 'Nothing to share yet')
  })

  await check('AC-18 handing over ownership keeps the address and moves control to the new owner', async () => {
    assert.equal((await call(null, 'GET', `/public/itinerary/${slug}`)).status, 200)
    const handed = await call(OWNER, 'POST', `/trips/${trip._id}/owner`, { userId: EDITOR })
    assert.equal(handed.status, 200)
    assert.equal((await call(null, 'GET', `/public/itinerary/${slug}`)).status, 200)
    assert.equal((await call(OWNER, 'GET', share)).status, 403)
    assert.equal((await call(OWNER, 'POST', `${share}/publish`)).status, 403)
    const now = await call(EDITOR, 'GET', share)
    assert.equal(now.status, 200)
    assert.equal(now.body.slug, slug)
    assert.equal((await call(EDITOR, 'DELETE', `${share}/publish`)).status, 200)
    assert.equal((await call(null, 'GET', `/public/itinerary/${slug}`)).status, 404)
    const again = await call(EDITOR, 'POST', `${share}/publish`)
    assert.equal(again.status, 200)
    slug = again.body.slug
    assert.equal((await call(null, 'GET', `/public/itinerary/${slug}`)).status, 200)
  })

  await check('AC-18 deleting the trip deletes its share record and the address stops working', async () => {
    await deleteTripCascade(trip._id)
    assert.equal(await sharedItineraries.countDocuments({ tripId: trip._id }), 0)
    assert.equal((await call(null, 'GET', `/public/itinerary/${slug}`)).status, 404)
  })

  console.log(`All ${passed} share route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
