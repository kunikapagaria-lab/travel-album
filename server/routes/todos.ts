import { Hono, type Context } from 'hono'
import { bulkTodoInput, createTodoInput, patchTodoInput, reopenTodoInput } from '../../shared/schema/index.js'
import type { AppEnv } from '../guard.js'
import { createTodo, createTodoBulk, deleteTodo, listTodos, patchTodo, reopenTodos } from '../todos/todos.js'
import { currentUser, jsonBody } from '../validate.js'

/** The trip id from the parent mount (`/trips/:id`). */
const tripIdOf = (c: Context<AppEnv>) => (c.req.param() as Record<string, string>).id!

/**
 * The to do routes under /api/trips/:id (spec 0014). Each one checks
 * membership on the server first (AC-14). The fixed paths `/todos/bulk` and
 * `/todos/reopen` are POST only, so they never clash with `/todos/:todoId`.
 */
export const todoRoutes = new Hono<AppEnv>()
  .get('/todos', async (c) => c.json(await listTodos(tripIdOf(c), currentUser(c).id)))
  .post('/todos', jsonBody(createTodoInput), async (c) => {
    const { item, created } = await createTodo(tripIdOf(c), currentUser(c).id, c.req.valid('json'))
    return c.json(item, created ? 201 : 200)
  })
  .post('/todos/bulk', jsonBody(bulkTodoInput), async (c) =>
    c.json(await createTodoBulk(tripIdOf(c), currentUser(c).id, c.req.valid('json')), 201),
  )
  .post('/todos/reopen', jsonBody(reopenTodoInput), async (c) =>
    c.json(await reopenTodos(tripIdOf(c), currentUser(c).id, c.req.valid('json').list)),
  )
  .patch('/todos/:todoId', jsonBody(patchTodoInput), async (c) =>
    c.json(await patchTodo(tripIdOf(c), c.req.param('todoId'), currentUser(c).id, c.req.valid('json'))),
  )
  .delete('/todos/:todoId', async (c) => {
    await deleteTodo(tripIdOf(c), c.req.param('todoId'), currentUser(c).id)
    return c.body(null, 204)
  })
