/**
 * Route checks for spec 0013 (AC-7, AC-8, AC-10, AC-12 to AC-16, AC-18, AC-19).
 * Runs the real packing and trip routes against a THROWAWAY database on your
 * Atlas cluster (travel_album_check_<random>) and drops it at the end. Sign in
 * is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:packing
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
const { packingItems, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { syncTrips } = await import('../server/sync/sync.js')
const { deleteTripCascade } = await import('../server/trips/cascade.js')
const { LIMITS } = await import('../shared/limits.js')
const { keysAtEnd } = await import('../shared/packing-rules.js')
const { makePacking, makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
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

type Item = {
  id: string
  list: 'shared' | 'mine'
  text: string
  section: string | null
  assigneeId: string | null
  packed: boolean
  packedBy: string | null
  sortKey: string
}
const newItem = (over: Record<string, unknown> = {}) => ({ id: uuidv7(), list: 'shared', text: 'Speaker', ...over })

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
  const at = '2026-11-01T00:00:00.000Z'
  const trip = makeTrip({
    members: [
      { userId: OWNER, role: 'owner', joinedAt: at },
      { userId: EDITOR, role: 'editor', joinedAt: at },
    ],
  })
  const other = makeTrip({ inviteToken: 'b'.repeat(43), members: [{ userId: STRANGER, role: 'owner', joinedAt: at }] })
  await trips.insertMany([trip, other])
  const base = `/trips/${trip._id}/packing`
  const revNow = async () => (await trips.findOne({ _id: trip._id }))!.rev ?? 0

  let speaker!: Item
  await check('AC-6, AC-7 create on the shared list: owner null, key at the end, no tripId in the view', async () => {
    const r = await call(OWNER, 'POST', base, newItem({ text: '  Speaker ', section: 'Gadgets' }))
    assert.equal(r.status, 201)
    assert.equal(r.body.text, 'Speaker')
    assert.equal(r.body.list, 'shared')
    assert.equal(r.body.section, 'Gadgets')
    assert.equal(r.body.packed, false)
    assert.ok(!('tripId' in r.body) && !('ownerId' in r.body))
    const row = await packingItems.findOne({ _id: r.body.id })
    assert.equal(row?.ownerId, null)
    speaker = r.body
    const second = await call(OWNER, 'POST', base, newItem({ text: 'Power strip' }))
    assert.ok(second.body.sortKey > speaker.sortKey)
  })

  await check('AC-18 every write raises the trip revision, personal ones too', async () => {
    const before = await revNow()
    await call(OWNER, 'POST', base, newItem({ list: 'mine', text: 'Charger' }))
    assert.equal(await revNow(), before + 1)
  })

  await check('AC-7 empty or too long text is 400', async () => {
    assert.equal((await call(OWNER, 'POST', base, newItem({ text: '   ' }))).status, 400)
    assert.equal((await call(OWNER, 'POST', base, newItem({ text: 'x'.repeat(201) }))).status, 400)
    assert.equal((await call(OWNER, 'POST', base, newItem({ list: 'nobody' }))).status, 400)
  })

  await check('AC-6 a section typed in another case reuses the existing spelling', async () => {
    const r = await call(EDITOR, 'POST', base, newItem({ text: 'Speaker stand', section: ' gadgets ' }))
    assert.equal(r.body.section, 'Gadgets')
  })

  await check('Create is idempotent by id (Undo reuses it, and keeps the packed state)', async () => {
    const again = await call(EDITOR, 'POST', base, { ...newItem(), id: speaker.id })
    assert.equal(again.status, 200)
    assert.equal(again.body.text, 'Speaker')
    const undo = await call(OWNER, 'POST', base, newItem({ text: 'Undone', packed: true }))
    assert.equal(undo.body.packed, true)
    assert.equal(undo.body.packedBy, OWNER)
  })

  await check('AC-10 assign: a current member works, a stranger or the Mine list is 400, null clears', async () => {
    const ok = await call(OWNER, 'PATCH', `${base}/${speaker.id}`, { assigneeId: EDITOR })
    assert.equal(ok.body.assigneeId, EDITOR)
    assert.equal((await call(OWNER, 'PATCH', `${base}/${speaker.id}`, { assigneeId: STRANGER })).status, 400)
    assert.equal((await call(OWNER, 'POST', base, newItem({ assigneeId: STRANGER }))).status, 400)
    assert.equal((await call(OWNER, 'POST', base, newItem({ list: 'mine', assigneeId: EDITOR }))).status, 400)
    const cleared = await call(EDITOR, 'PATCH', `${base}/${speaker.id}`, { assigneeId: null })
    assert.equal(cleared.body.assigneeId, null)
  })

  await check(
    'AC-3, AC-19 ticking records who ticked; the later person wins; unticking clears; fields merge',
    async () => {
      const a = await call(OWNER, 'PATCH', `${base}/${speaker.id}`, { packed: true })
      assert.deepEqual([a.body.packed, a.body.packedBy], [true, OWNER])
      const b = await call(EDITOR, 'PATCH', `${base}/${speaker.id}`, { packed: true })
      assert.equal(b.body.packedBy, EDITOR)
      await call(OWNER, 'PATCH', `${base}/${speaker.id}`, { text: 'Big speaker' })
      await call(EDITOR, 'PATCH', `${base}/${speaker.id}`, { section: 'Music' })
      const row = await packingItems.findOne({ _id: speaker.id })
      assert.deepEqual([row?.text, row?.section, row?.packed], ['Big speaker', 'Music', true])
      const c = await call(OWNER, 'PATCH', `${base}/${speaker.id}`, { packed: false })
      assert.deepEqual([c.body.packed, c.body.packedBy], [false, null])
    },
  )

  await check('A patch to a deleted item is 404, and an empty patch is 400', async () => {
    assert.equal((await call(OWNER, 'PATCH', `${base}/${uuidv7()}`, { text: 'x' })).status, 404)
    assert.equal((await call(OWNER, 'PATCH', `${base}/${speaker.id}`, {})).status, 400)
  })

  await check('AC-14 a personal item is invisible to everyone else, even the trip owner', async () => {
    const mine = await call(EDITOR, 'POST', base, newItem({ list: 'mine', text: 'Private pills' }))
    assert.equal(mine.status, 201)
    const id = mine.body.id as string
    const ownerList = (await call(OWNER, 'GET', base)).body as Item[]
    assert.ok(!ownerList.some((x) => x.id === id))
    assert.ok(((await call(EDITOR, 'GET', base)).body as Item[]).some((x) => x.id === id))
    assert.equal((await call(OWNER, 'PATCH', `${base}/${id}`, { text: 'mine now' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${id}`)).status, 404)
    // The same id from someone else is a conflict, never a reveal.
    assert.equal((await call(OWNER, 'POST', base, { id, list: 'mine', text: 'x' })).status, 409)
    assert.equal((await call(OWNER, 'POST', base, { id, list: 'shared', text: 'x' })).status, 409)
    assert.ok(await packingItems.findOne({ _id: id, text: 'Private pills' }))
  })

  await check('AC-14, AC-18 sync gives shared plus your own, never anyone else’s', async () => {
    const forOwner = (await syncTrips(OWNER, { have: {} })).changed.find((t) => t.trip.id === trip._id)!
    const forEditor = (await syncTrips(EDITOR, { have: {} })).changed.find((t) => t.trip.id === trip._id)!
    assert.ok(forEditor.packing.some((x) => x.text === 'Private pills'))
    assert.ok(!forOwner.packing.some((x) => x.text === 'Private pills'))
    assert.ok(forOwner.packing.some((x) => x.text === 'Charger' && x.list === 'mine'))
    assert.ok(!forEditor.packing.some((x) => x.text === 'Charger'))
  })

  await check('AC-14 a stranger gets 403; an id from another trip is 404; no tripId answers 404', async () => {
    assert.equal((await call(STRANGER, 'GET', base)).status, 403)
    assert.equal((await call(STRANGER, 'POST', base, newItem())).status, 403)
    assert.equal(
      (await call(STRANGER, 'POST', `${base}/bulk`, { list: 'shared', items: [{ id: uuidv7(), text: 'x' }] })).status,
      403,
    )
    assert.equal((await call(STRANGER, 'POST', `${base}/untick`, { list: 'shared' })).status, 403)
    assert.equal((await call(null, 'GET', base)).status, 401)
    const theirs = makePacking(other)
    await packingItems.insertOne(theirs)
    assert.equal((await call(OWNER, 'PATCH', `${base}/${theirs._id}`, { text: 'x' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${theirs._id}`)).status, 404)
    assert.equal((await call(OWNER, 'POST', base, { id: theirs._id, list: 'shared', text: 'x' })).status, 409)
    assert.ok(!((await call(EDITOR, 'GET', base)).body as Item[]).some((x) => x.id === theirs._id))
    assert.equal((await call(OWNER, 'GET', `/trips/${uuidv7()}/packing`)).status, 404)
  })

  await check('AC-8 bulk adds in order, in one section; a retry adds nothing twice', async () => {
    const items = ['Passport', 'Visa', 'Tickets'].map((text) => ({ id: uuidv7(), text }))
    const r = await call(OWNER, 'POST', `${base}/bulk`, { list: 'shared', section: 'Documents', items })
    assert.equal(r.status, 201)
    assert.deepEqual(
      (r.body as Item[]).map((x) => x.text),
      ['Passport', 'Visa', 'Tickets'],
    )
    assert.ok((r.body as Item[]).every((x) => x.section === 'Documents'))
    const keys = (r.body as Item[]).map((x) => x.sortKey)
    assert.deepEqual([...keys].sort(), keys)
    const before = await packingItems.countDocuments({ tripId: trip._id })
    const retry = await call(OWNER, 'POST', `${base}/bulk`, { list: 'shared', section: 'Documents', items })
    assert.equal(retry.status, 201)
    assert.equal(retry.body.length, 3)
    assert.equal(await packingItems.countDocuments({ tripId: trip._id }), before)
    assert.equal((await call(OWNER, 'POST', `${base}/bulk`, { list: 'shared', items: [] })).status, 400)
    const dup = { id: uuidv7(), text: 'a' }
    assert.equal((await call(OWNER, 'POST', `${base}/bulk`, { list: 'shared', items: [dup, dup] })).status, 400)
  })

  await check('AC-12 untick all clears one list only; the shared one is for the group', async () => {
    await call(OWNER, 'POST', base, newItem({ list: 'mine', text: 'Mine packed', packed: true }))
    await call(EDITOR, 'POST', base, newItem({ list: 'mine', text: 'Editor packed', packed: true }))
    const shared = await call(OWNER, 'POST', base, newItem({ text: 'Shared packed', packed: true }))
    const r = await call(OWNER, 'POST', `${base}/untick`, { list: 'mine' })
    assert.equal(r.status, 200)
    assert.ok(r.body.changed >= 1)
    const owners = (await call(OWNER, 'GET', base)).body as Item[]
    assert.ok(owners.filter((x) => x.list === 'mine').every((x) => !x.packed))
    assert.ok(owners.find((x) => x.id === shared.body.id)?.packed)
    assert.ok((await packingItems.findOne({ text: 'Editor packed' }))?.packed)
    const all = await call(EDITOR, 'POST', `${base}/untick`, { list: 'shared' })
    assert.ok(all.body.changed >= 1)
    assert.ok(
      ((await call(OWNER, 'GET', base)).body as Item[]).filter((x) => x.list === 'shared').every((x) => !x.packed),
    )
    const none = await call(EDITOR, 'POST', `${base}/untick`, { list: 'shared' })
    assert.equal(none.body.changed, 0)
  })

  await check('AC-11 delete, a second delete is 404, and creating the same id brings it back', async () => {
    const made = await call(OWNER, 'POST', base, newItem({ text: 'Umbrella', section: 'Rain' }))
    assert.equal((await call(OWNER, 'DELETE', `${base}/${made.body.id}`)).status, 204)
    assert.equal((await call(OWNER, 'DELETE', `${base}/${made.body.id}`)).status, 404)
    const back = await call(OWNER, 'POST', base, {
      id: made.body.id,
      list: 'shared',
      text: 'Umbrella',
      section: 'Rain',
    })
    assert.equal(back.status, 201)
  })

  await check('AC-15 leaving deletes their personal items and clears them as assignee; shared items stay', async () => {
    const ravi = await call(EDITOR, 'POST', base, newItem({ text: 'Ravi tick', packed: true }))
    const assigned = await call(OWNER, 'POST', base, newItem({ text: 'Ravi brings', assigneeId: EDITOR }))
    const before = await revNow()
    assert.equal((await call(EDITOR, 'POST', `/trips/${trip._id}/leave`)).status, 204)
    assert.equal(await packingItems.countDocuments({ tripId: trip._id, ownerId: EDITOR }), 0)
    assert.equal((await packingItems.findOne({ _id: assigned.body.id }))?.assigneeId, null)
    assert.ok(await packingItems.findOne({ _id: ravi.body.id }))
    assert.ok((await revNow()) > before)
    // The list the owner reads names the person who left.
    const list = (await call(OWNER, 'GET', base)).body as (Item & { packedByName?: string })[]
    assert.equal(list.find((x) => x.id === ravi.body.id)?.packedByName, 'Ravi')
  })

  await check('AC-13 the 301st item on a list is refused, per list and per person', async () => {
    const have = await packingItems.countDocuments({ tripId: trip._id, ownerId: null })
    const fill = keysAtEnd(null, LIMITS.packingItems - have)
    await packingItems.insertMany(fill.map((sortKey) => makePacking(trip, { sortKey })))
    const r = await call(OWNER, 'POST', base, newItem({ text: 'One too many' }))
    assert.equal(r.status, 409)
    assert.equal(r.body.error.message, `The shared list already has ${LIMITS.packingItems} items`)
    const mine = await call(OWNER, 'POST', base, newItem({ list: 'mine', text: 'Still room on mine' }))
    assert.equal(mine.status, 201)
    const haveMine = await packingItems.countDocuments({ tripId: trip._id, ownerId: OWNER })
    await packingItems.insertMany(
      keysAtEnd(null, LIMITS.packingItems - 5 - haveMine).map((sortKey) =>
        makePacking(trip, { ownerId: OWNER, sortKey }),
      ),
    )
    const room = 5
    const tooMany = await call(OWNER, 'POST', `${base}/bulk`, {
      list: 'mine',
      items: Array.from({ length: 6 }, () => ({ id: uuidv7(), text: 'x' })),
    })
    assert.equal(tooMany.status, 409)
    assert.equal(tooMany.body.error.message, `You can add ${room} more items to this list; your paste has 6`)
    assert.equal(await packingItems.countDocuments({ tripId: trip._id, ownerId: OWNER }), LIMITS.packingItems - room)
    const fits = await call(OWNER, 'POST', `${base}/bulk`, {
      list: 'mine',
      items: Array.from({ length: 5 }, () => ({ id: uuidv7(), text: 'x' })),
    })
    assert.equal(fits.status, 201)
  })

  await check('AC-16 deleting the trip deletes every packing item, shared and personal', async () => {
    assert.ok((await packingItems.countDocuments({ tripId: trip._id })) > 0)
    await deleteTripCascade(trip._id)
    assert.equal(await packingItems.countDocuments({ tripId: trip._id }), 0)
    assert.equal(await packingItems.countDocuments({ tripId: other._id }), 1)
  })

  console.log(`All ${passed} packing route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
