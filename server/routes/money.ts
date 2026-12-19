import { Hono, type Context } from 'hono'
import { budgetInput, createExpenseInput, createSettlementInput, patchExpenseInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import {
  createExpense,
  createSettlement,
  deleteExpense,
  deleteSettlement,
  listMoney,
  patchExpense,
  setBudget,
} from '../money/money.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The money routes under /api/trips/:id (spec 0015). Each one checks
 * membership on the server first, then the rights for that action (AC-18).
 */
export const moneyRoutes = new Hono<AppEnv>()
  .get('/money', async (c) => c.json(await listMoney(tripIdOf(c), currentUser(c).id)))
  .post('/expenses', jsonBody(createExpenseInput), async (c) => {
    const { item, created } = await createExpense(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(item, created ? 201 : 200)
  })
  .patch('/expenses/:expenseId', jsonBody(patchExpenseInput), async (c) =>
    c.json(await patchExpense(tripIdOf(c), c.req.param('expenseId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/expenses/:expenseId', async (c) => {
    await deleteExpense(tripIdOf(c), c.req.param('expenseId'), currentUser(c).id)
    return c.body(null, 204)
  })
  .post('/settlements', jsonBody(createSettlementInput), async (c) => {
    const { item, created } = await createSettlement(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(item, created ? 201 : 200)
  })
  .delete('/settlements/:settlementId', async (c) => {
    await deleteSettlement(tripIdOf(c), c.req.param('settlementId'), currentUser(c).id)
    return c.body(null, 204)
  })
  .put('/budget', jsonBody(budgetInput), async (c) =>
    c.json(await setBudget(tripIdOf(c), currentUser(c).id, c.req.valid('json'))),
  )
