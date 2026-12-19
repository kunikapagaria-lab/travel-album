/**
 * Database checks for spec 0002 (AC-2, AC-3, AC-7, AC-8, AC-10, AC-11, AC-12).
 * Runs against a THROWAWAY database on your Atlas cluster
 * (travel_album_check_<random>) and drops it at the end. Your real data is
 * never touched. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:db
 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { ObjectId } from 'mongodb'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}
process.env.MONGODB_DB = `travel_album_check_${randomBytes(4).toString('hex')}`

const { db, mongoClient } = await import('../server/db.js')
const { ensureIndexes } = await import('../server/indexes.js')
const { bookings, items, trips, users } = await import('../server/collections.js')
const m = await import('../server/membership.js')
const { deleteTripCascade } = await import('../server/trips/cascade.js')
const { rescheduleForNewDates } = await import('../server/trips/reschedule.js')
const { ApiError } = await import('../server/errors.js')
const { makeBooking, makeItem, makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
const { newInviteToken } = await import('../server/tokens.js')

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'ok'
  } catch (e) {
    if (e instanceof ApiError) return e.code
    throw e
  }
}

let passed = 0
async function check(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ok  ${name}`)
}

console.log(`Using throwaway database ${db.databaseName}`)
try {
  await check('AC-8 indexes are created, and a second run changes nothing', async () => {
    await ensureIndexes(db)
    const before = await db.collection('trips').indexes()
    await ensureIndexes(db)
    const after = await db.collection('trips').indexes()
    assert.deepEqual(after, before)
    assert.ok(after.some((i) => i.name === 'inviteToken_unique' && i.unique))
  })

  const trip = makeTrip({ inviteToken: newInviteToken() })
  await trips.insertOne(trip)
  await users.insertMany([
    { _id: new ObjectId(OWNER), name: 'Asha' },
    { _id: new ObjectId(EDITOR), name: 'Ravi' },
    { _id: new ObjectId(STRANGER), name: 'Meera' },
  ])

  await check('AC-2 members get the trip, strangers 403, missing 404, editors 403 for owner actions', async () => {
    assert.equal((await m.requireTripMember(EDITOR, trip._id))._id, trip._id)
    assert.equal(await code(m.requireTripMember(STRANGER, trip._id)), 'forbidden')
    assert.equal(await code(m.requireTripMember(OWNER, '0192f3a4-5b6c-7d8e-9f01-23456789abcd')), 'not_found')
    assert.equal(await code(m.requireTripMember(EDITOR, trip._id, { role: 'owner' })), 'forbidden')
  })

  await check('AC-3 listMyTrips returns only the user’s trips', async () => {
    const other = makeTrip({
      members: [{ userId: STRANGER, role: 'owner', joinedAt: trip.createdAt }],
      inviteToken: null,
    })
    await trips.insertOne(other)
    assert.deepEqual(
      (await m.listMyTrips(EDITOR)).map((t) => t._id),
      [trip._id],
    )
    assert.deepEqual(
      (await m.listMyTrips(STRANGER)).map((t) => t._id),
      [other._id],
    )
    await trips.deleteOne({ _id: other._id })
  })

  await check('AC-10 tripScope keeps reads and writes inside the trip', async () => {
    const mine = makeItem(trip)
    const scope = m.tripScope(EDITOR, trip)
    await scope.insertOne('items', mine)
    const foreign = makeItem(makeTrip())
    assert.equal(await code(scope.insertOne('items', foreign)), 'forbidden')
    await items.insertOne(foreign)
    assert.equal(await scope.findOne('items', { _id: foreign._id }), null)
    assert.equal((await scope.updateOne('items', { _id: foreign._id }, { $set: { title: 'hijack' } })).matchedCount, 0)
    assert.equal(
      await code(scope.updateOne('items', { _id: mine._id }, { $set: { tripId: foreign.tripId } })),
      'forbidden',
    )
    assert.equal(await scope.countDocuments('items'), 1)
    await items.deleteOne({ _id: foreign._id })
  })

  await check('AC-12 racing joins add the user once; a full trip refuses more', async () => {
    const results = await Promise.all([1, 2, 3].map(() => code(m.joinByInvite(STRANGER, trip.inviteToken!))))
    assert.equal(results.filter((r) => r === 'ok').length, 1)
    assert.ok(results.every((r) => r === 'ok' || r === 'conflict'))
    const after = await trips.findOne({ _id: trip._id })
    assert.equal(after!.members.filter((x) => x.userId === STRANGER).length, 1)

    const full = makeTrip({
      inviteToken: newInviteToken(),
      members: Array.from(
        { length: 20 },
        (_, i) => ({ userId: `u${i}`, role: i === 0 ? 'owner' : 'editor', joinedAt: trip.createdAt }) as const,
      ),
    })
    await trips.insertOne(full)
    assert.equal(await code(m.joinByInvite('newcomer', full.inviteToken!)), 'conflict')
    await trips.deleteOne({ _id: full._id })
  })

  await check('AC-12 hand over keeps exactly one owner', async () => {
    await m.handOverOwnership(trip._id, OWNER, EDITOR)
    let t = await trips.findOne({ _id: trip._id })
    assert.deepEqual(
      t!.members.filter((x) => x.role === 'owner').map((x) => x.userId),
      [EDITOR],
    )
    await m.handOverOwnership(trip._id, EDITOR, OWNER)
    t = await trips.findOne({ _id: trip._id })
    assert.deepEqual(
      t!.members.filter((x) => x.role === 'owner').map((x) => x.userId),
      [OWNER],
    )
  })

  await check('AC-11 removal records a former member, resets the link, and cleans travellers', async () => {
    const solo = makeBooking(trip, { travellerIds: [STRANGER] })
    const shared = makeBooking(trip, { travellerIds: [OWNER, STRANGER] })
    await bookings.insertMany([solo, shared])
    const oldToken = (await trips.findOne({ _id: trip._id }))!.inviteToken!

    await m.removeMember(trip._id, STRANGER, OWNER)
    const t = (await trips.findOne({ _id: trip._id }))!
    assert.ok(!t.members.some((x) => x.userId === STRANGER))
    assert.deepEqual(
      t.formerMembers.map((f) => [f.userId, f.name]),
      [[STRANGER, 'Meera']],
    )
    assert.notEqual(t.inviteToken, oldToken)
    assert.equal(await code(m.joinByInvite(STRANGER, oldToken)), 'not_found')
    assert.deepEqual((await bookings.findOne({ _id: shared._id }))!.travellerIds, [OWNER])
    assert.deepEqual((await bookings.findOne({ _id: solo._id }))!.travellerIds.sort(), [EDITOR, OWNER].sort())
    assert.equal(await code(m.leaveTrip(trip._id, OWNER)), 'conflict')
  })

  await check('AC-6 date change runs in a transaction', async () => {
    const late = makeItem(trip, { startDay: '2026-12-25' })
    await items.insertOne(late)
    const r = await rescheduleForNewDates(trip._id, '2026-12-20', '2026-12-23', 'trim', OWNER)
    assert.ok(r.movedToNotScheduled >= 1)
    assert.equal((await items.findOne({ _id: late._id }))!.startDay, null)
    assert.equal((await trips.findOne({ _id: trip._id }))!.endDay, '2026-12-23')
  })

  await check('AC-7 cascade removes every trip scoped record and returns the R2 prefix', async () => {
    const { r2Prefix } = await deleteTripCascade(trip._id)
    assert.equal(r2Prefix, `trips/${trip._id}/`)
    assert.equal(await trips.countDocuments({ _id: trip._id }), 0)
    assert.equal(await items.countDocuments({ tripId: trip._id }), 0)
    assert.equal(await bookings.countDocuments({ tripId: trip._id }), 0)
  })

  console.log(`All ${passed} database checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
