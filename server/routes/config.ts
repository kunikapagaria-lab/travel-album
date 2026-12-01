import { Hono } from 'hono'
import type { ConfigResponse } from '../../shared/auth.js'
import { googleSignIn } from '../env.js'

/** What the sign in pages may offer (spec 0004). Public. */
export const configRoutes = new Hono().get('/', (c) => c.json<ConfigResponse>({ googleSignIn }))
