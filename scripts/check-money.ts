/**
 * Route checks for spec 0015 (AC-4 to AC-8, AC-10, AC-12 to AC-24).
 * Runs the real money and trip routes against a THROWAWAY database on your
 * Atlas cluster (travel_album_check_<random>) and drops it at the end. Sign in
 * is stood in for by an `x-test-user` header. Needs MONGODB_URI in .env.
 *
 * Usage: pnpm check:money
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
const { expenses, settlements, trips, users } = await import('../server/collections.js')
const { handleError } = await import('../server/errors.js')
const { tripRoutes } = await import('../server/routes/trips.js')
const { syncTrips } = await import('../server/sync/sync.js')
const { deleteTripCascade } = await import('../server/trips/cascade.js')
const { balances, suggestedPayments } = await import('../shared/balances.js')
const { LIMITS } = await import('../shared/limits.js')
const { makeExpense, makeSettlement, makeTrip, OWNER, EDITOR, STRANGER } = await import('../tests/fixtures.js')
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

type Expense = {
  id: string
  title: string
  amount: string
  category: string
  paidBy: string
  splitMode: string
  shares: { userId: string; amount: string }[]
  createdBy: string
}
type Money = {
  expenses: Expense[]
  settlements: { id: string; fromUserId: string; toUserId: string; amount: string; createdBy: string }[]
  formerMembers: { userId: string; name: string }[]
}

const split = (userIds: string[]) => ({ mode: 'equal', userIds })
const newExpense = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  amount: '100',
  category: 'food',
  day: '2026-12-20',
  paidBy: OWNER,
  split: split([OWNER, EDITOR]),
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
  const at = '2026-11-01T00:00:00.000Z'
  const trip = makeTrip({
    members: [
      { userId: OWNER, role: 'owner', joinedAt: at },
      { userId: EDITOR, role: 'editor', joinedAt: at },
    ],
  })
  const other = makeTrip({ inviteToken: 'b'.repeat(43), members: [{ userId: STRANGER, role: 'owner', joinedAt: at }] })
  await trips.insertMany([trip, other])
  const base = `/trips/${trip._id}`
  const revNow = async () => (await trips.findOne({ _id: trip._id }))!.rev ?? 0
  const moneyFor = async (user: string) => (await call(user, 'GET', `${base}/money`)).body as Money

  let dinner!: Expense
  await check(
    'AC-3, AC-5 create: blank title is the category label, equal shares round, no tripId in the view',
    async () => {
      const r = await call(
        OWNER,
        'POST',
        `${base}/expenses`,
        newExpense({ amount: '100', split: split([OWNER, EDITOR]), title: '  ' }),
      )
      assert.equal(r.status, 201)
      assert.equal(r.body.title, 'Food')
      assert.equal(r.body.amount, '100.00')
      assert.deepEqual(r.body.shares, [
        { userId: OWNER, amount: '50.00' },
        { userId: EDITOR, amount: '50.00' },
      ])
      assert.ok(!('tripId' in r.body))
      dinner = r.body
      const odd = await call(
        OWNER,
        'POST',
        `${base}/expenses`,
        newExpense({ amount: '0.01', split: split([EDITOR, OWNER]) }),
      )
      assert.deepEqual(odd.body.shares, [
        { userId: EDITOR, amount: '0.01' },
        { userId: OWNER, amount: '0.00' },
      ])
    },
  )

  await check('AC-23 every money write raises the trip revision', async () => {
    const before = await revNow()
    await call(EDITOR, 'POST', `${base}/expenses`, newExpense({ paidBy: EDITOR, amount: '40' }))
    assert.equal(await revNow(), before + 1)
  })

  await check('AC-6 amounts must be money: zero, negative, 3 decimals, text and 10 digits are 400', async () => {
    for (const amount of ['0', '-5', '1.234', 'abc', '1234567890']) {
      assert.equal((await call(OWNER, 'POST', `${base}/expenses`, newExpense({ amount }))).status, 400, amount)
    }
    assert.equal((await call(OWNER, 'POST', `${base}/expenses`, newExpense({ category: 'fun' }))).status, 400)
    assert.equal((await call(OWNER, 'POST', `${base}/expenses`, newExpense({ split: split([]) }))).status, 400)
  })

  await check('AC-4, AC-19 exact shares must add up; payer and sharers must be current members', async () => {
    const bad = {
      mode: 'exact',
      shares: [
        { userId: OWNER, amount: '60' },
        { userId: EDITOR, amount: '39.99' },
      ],
    }
    const r = await call(OWNER, 'POST', `${base}/expenses`, newExpense({ split: bad }))
    assert.equal(r.status, 400)
    assert.match(r.body.error.message, /add up to 99.99, not 100.00/)
    const good = {
      mode: 'exact',
      shares: [
        { userId: OWNER, amount: '60' },
        { userId: EDITOR, amount: '40' },
      ],
    }
    const ok = await call(OWNER, 'POST', `${base}/expenses`, newExpense({ split: good }))
    assert.equal(ok.status, 201)
    assert.equal(ok.body.splitMode, 'exact')
    assert.equal((await call(OWNER, 'POST', `${base}/expenses`, newExpense({ paidBy: STRANGER }))).status, 400)
    assert.equal(
      (await call(OWNER, 'POST', `${base}/expenses`, newExpense({ split: split([OWNER, STRANGER]) }))).status,
      400,
    )
  })

  await check('Create is idempotent by id; the same id in another trip is 409', async () => {
    const again = await call(EDITOR, 'POST', `${base}/expenses`, { ...newExpense(), id: dinner.id })
    assert.equal(again.status, 200)
    assert.equal(again.body.amount, '100.00')
    const theirs = makeExpense(other)
    await expenses.insertOne(theirs)
    assert.equal((await call(OWNER, 'POST', `${base}/expenses`, { ...newExpense(), id: theirs._id })).status, 409)
  })

  await check('AC-7, AC-18 only whoever logged it or the owner may change or delete an expense', async () => {
    const mine = await call(EDITOR, 'POST', `${base}/expenses`, newExpense({ paidBy: EDITOR, amount: '12' }))
    // The owner did not log it, but may change it.
    assert.equal(
      (await call(OWNER, 'PATCH', `${base}/expenses/${mine.body.id}`, { title: 'Fixed by owner' })).status,
      200,
    )
    // The editor did not log the dinner, so no.
    const denied = await call(EDITOR, 'PATCH', `${base}/expenses/${dinner.id}`, { title: 'Mine now' })
    assert.equal(denied.status, 403)
    assert.match(denied.body.error.message, /Only whoever logged it or the trip owner/)
    assert.equal((await call(EDITOR, 'DELETE', `${base}/expenses/${dinner.id}`)).status, 403)
    assert.equal((await expenses.findOne({ _id: dinner.id }))?.title, 'Food')
    assert.equal((await call(EDITOR, 'DELETE', `${base}/expenses/${mine.body.id}`)).status, 204)
    assert.equal((await call(EDITOR, 'DELETE', `${base}/expenses/${mine.body.id}`)).status, 404)
  })

  await check('AC-7, AC-24 a patch changes only the fields sent; a new amount reshares an equal split', async () => {
    const r = await call(OWNER, 'PATCH', `${base}/expenses/${dinner.id}`, { amount: '101' })
    assert.equal(r.status, 200)
    assert.deepEqual(
      r.body.shares.map((s: { amount: string }) => s.amount),
      ['50.50', '50.50'],
    )
    assert.equal(r.body.title, 'Food')
    const row = await expenses.findOne({ _id: dinner.id })
    assert.deepEqual([row?.amount, row?.category, row?.createdBy], ['101.00', 'food', OWNER])
    assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${dinner.id}`, {})).status, 400)
    assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${uuidv7()}`, { title: 'x' })).status, 404)
    // An exact split with a new amount needs new shares.
    const exact = await call(
      OWNER,
      'POST',
      `${base}/expenses`,
      newExpense({
        split: {
          mode: 'exact',
          shares: [
            { userId: OWNER, amount: '70' },
            { userId: EDITOR, amount: '30' },
          ],
        },
      }),
    )
    assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${exact.body.id}`, { amount: '120' })).status, 400)
  })

  await check('AC-18 a stranger gets 403 everywhere; ids from another trip are 404; no trip is 404', async () => {
    for (const [m, p, b] of [
      ['GET', '/money', undefined],
      ['POST', '/expenses', newExpense()],
      ['POST', '/settlements', { id: uuidv7(), fromUserId: OWNER, toUserId: EDITOR, amount: '1' }],
      ['PUT', '/budget', { total: '100' }],
    ] as const) {
      assert.equal((await call(STRANGER, m, `${base}${p}`, b)).status, 403, `${m} ${p}`)
    }
    assert.equal((await call(null, 'GET', `${base}/money`)).status, 401)
    const theirs = makeExpense(other)
    await expenses.insertOne(theirs)
    assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${theirs._id}`, { title: 'x' })).status, 404)
    assert.equal((await call(OWNER, 'DELETE', `${base}/expenses/${theirs._id}`)).status, 404)
    assert.ok(!(await moneyFor(OWNER)).expenses.some((x) => x.id === theirs._id))
    assert.equal((await call(OWNER, 'GET', `/trips/${uuidv7()}/money`)).status, 404)
  })

  await check('AC-12, AC-13 balances and suggested payments from the API data add up and settle to zero', async () => {
    const m = await moneyFor(OWNER)
    const nets = balances(m.expenses, m.settlements)
    assert.equal([...nets.values()].reduce((a, v) => a + Number(v), 0).toFixed(2), '0.00')
    const pays = suggestedPayments(nets)
    assert.ok(pays.length <= 1)
    for (const p of pays) {
      assert.equal(
        (
          await call(p.from === OWNER ? OWNER : EDITOR, 'POST', `${base}/settlements`, {
            id: uuidv7(),
            fromUserId: p.from,
            toUserId: p.to,
            amount: p.amount,
          })
        ).status,
        201,
      )
    }
    const after = await moneyFor(OWNER)
    assert.deepEqual(suggestedPayments(balances(after.expenses, after.settlements)), [])
  })

  let paid!: { id: string }
  await check(
    'AC-14, AC-15, AC-19 payments: payer, receiver or owner records; different people; known people; delete rights',
    async () => {
      const mk = (over: Record<string, unknown> = {}) => ({
        id: uuidv7(),
        fromUserId: EDITOR,
        toUserId: OWNER,
        amount: '5',
        ...over,
      })
      const ok = await call(EDITOR, 'POST', `${base}/settlements`, mk())
      assert.equal(ok.status, 201)
      paid = ok.body
      assert.equal((await call(EDITOR, 'POST', `${base}/settlements`, { ...mk(), id: paid.id })).status, 200)
      assert.equal(
        (await call(OWNER, 'POST', `${base}/settlements`, mk({ toUserId: EDITOR, fromUserId: EDITOR }))).status,
        400,
      )
      assert.equal((await call(OWNER, 'POST', `${base}/settlements`, mk({ fromUserId: STRANGER }))).status, 400)
      assert.equal((await call(OWNER, 'POST', `${base}/settlements`, mk({ amount: '0' }))).status, 400)
      // The owner may record between two others; here the owner is the receiver, so use a former member below.
      assert.equal((await call(OWNER, 'DELETE', `${base}/settlements/${paid.id}`)).status, 204)
      assert.equal((await call(OWNER, 'DELETE', `${base}/settlements/${paid.id}`)).status, 404)
    },
  )

  await check(
    'AC-10 only the owner sets the budget; a missing amount clears it; it comes back on the trip view and sync',
    async () => {
      assert.equal((await call(EDITOR, 'PUT', `${base}/budget`, { total: '5000' })).status, 403)
      const r = await call(OWNER, 'PUT', `${base}/budget`, {
        total: '5000',
        byCategory: { food: '800.5', stay: '2000' },
      })
      assert.equal(r.status, 200)
      assert.deepEqual(r.body.budget, { total: '5000.00', byCategory: { food: '800.50', stay: '2000.00' } })
      const view = (await call(EDITOR, 'GET', base)).body
      assert.equal(view.budget.total, '5000.00')
      const synced = (await syncTrips(EDITOR, { have: {} })).changed.find((t) => t.trip.id === trip._id)!
      assert.equal(synced.trip.budget?.byCategory.food, '800.50')
      assert.ok(synced.money.expenses.length > 0)
      assert.equal((await call(OWNER, 'PUT', `${base}/budget`, { total: '0' })).status, 400)
      const cleared = await call(OWNER, 'PUT', `${base}/budget`, { byCategory: { food: '900' } })
      assert.deepEqual(cleared.body.budget, { byCategory: { food: '900.00' } })
      const none = await call(OWNER, 'PUT', `${base}/budget`, {})
      assert.equal(none.body.budget, null)
      assert.equal((await call(OWNER, 'GET', base)).body.budget, null)
    },
  )

  await check('AC-21 the currency is locked once a budget, an expense or a payment exists', async () => {
    const locked = await call(OWNER, 'PATCH', base, { currency: 'USD' })
    assert.equal(locked.status, 409)
    assert.equal(locked.body.error.message, 'The currency is locked once a cost is entered')
    // A trip with nothing money related can still change it.
    const clean = makeTrip({ inviteToken: 'c'.repeat(43), members: [{ userId: OWNER, role: 'owner', joinedAt: at }] })
    await trips.insertOne(clean)
    assert.equal((await call(OWNER, 'PATCH', `/trips/${clean._id}`, { currency: 'USD' })).status, 200)
    // A budget alone locks it.
    await call(OWNER, 'PUT', `/trips/${clean._id}/budget`, { total: '10' })
    assert.equal((await call(OWNER, 'PATCH', `/trips/${clean._id}`, { currency: 'EUR' })).status, 409)
    await trips.deleteOne({ _id: clean._id })
  })

  await check(
    'AC-16, AC-20 leaving keeps expenses and payments, and the owner can record for the person who left',
    async () => {
      const ravi = await call(
        EDITOR,
        'POST',
        `${base}/expenses`,
        newExpense({ paidBy: EDITOR, amount: '30', title: 'Ravi paid' }),
      )
      const count = await expenses.countDocuments({ tripId: trip._id })
      const settledCount = await settlements.countDocuments({ tripId: trip._id })
      assert.equal((await call(EDITOR, 'POST', `${base}/leave`)).status, 204)
      assert.equal(await expenses.countDocuments({ tripId: trip._id }), count)
      assert.equal(await settlements.countDocuments({ tripId: trip._id }), settledCount)
      const m = await moneyFor(OWNER)
      assert.deepEqual(m.formerMembers, [{ userId: EDITOR, name: 'Ravi' }])
      assert.ok(m.expenses.some((x) => x.id === ravi.body.id && x.paidBy === EDITOR))
      // The person who left cannot reach the trip, but the owner records a payment for them.
      assert.equal((await call(EDITOR, 'GET', `${base}/money`)).status, 403)
      const rec = await call(OWNER, 'POST', `${base}/settlements`, {
        id: uuidv7(),
        fromUserId: OWNER,
        toUserId: EDITOR,
        amount: '1',
      })
      assert.equal(rec.status, 201)
      // A new expense cannot name them any more, but an edit to an old one can keep them.
      assert.equal((await call(OWNER, 'POST', `${base}/expenses`, newExpense({ paidBy: EDITOR }))).status, 400)
      assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${ravi.body.id}`, { notes: 'kept' })).status, 200)
      assert.equal((await call(OWNER, 'PATCH', `${base}/expenses/${ravi.body.id}`, { paidBy: STRANGER })).status, 400)
    },
  )

  await check('AC-17 the 1001st expense and the 501st payment are refused', async () => {
    const have = await expenses.countDocuments({ tripId: trip._id })
    await expenses.insertMany(Array.from({ length: LIMITS.expenses - have }, () => makeExpense(trip)))
    const r = await call(OWNER, 'POST', `${base}/expenses`, newExpense({ split: split([OWNER]) }))
    assert.equal(r.status, 409)
    assert.equal(r.body.error.message, `This trip already has ${LIMITS.expenses} expenses`)
    const haveS = await settlements.countDocuments({ tripId: trip._id })
    await settlements.insertMany(Array.from({ length: LIMITS.settlements - haveS }, () => makeSettlement(trip)))
    const s = await call(OWNER, 'POST', `${base}/settlements`, {
      id: uuidv7(),
      fromUserId: OWNER,
      toUserId: EDITOR,
      amount: '1',
    })
    assert.equal(s.status, 409)
    assert.equal(s.body.error.message, `This trip already has ${LIMITS.settlements} payments recorded`)
  })

  await check('AC-20 deleting the trip deletes every expense and payment', async () => {
    assert.ok((await expenses.countDocuments({ tripId: trip._id })) > 0)
    await deleteTripCascade(trip._id)
    assert.equal(await expenses.countDocuments({ tripId: trip._id }), 0)
    assert.equal(await settlements.countDocuments({ tripId: trip._id }), 0)
    assert.ok((await expenses.countDocuments({ tripId: other._id })) > 0)
  })

  console.log(`All ${passed} money route checks passed.`)
} finally {
  await db.dropDatabase()
  console.log(`Dropped ${db.databaseName}`)
  await mongoClient.close()
}
