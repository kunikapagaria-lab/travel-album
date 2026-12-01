import { createAuthClient } from 'better-auth/react'

/**
 * Better Auth's browser client (spec 0004). Same origin, so it talks to /api/auth
 * through the Vite proxy locally and the Vercel function in production.
 * The session itself is read through `sessionQuery` (src/lib/session.ts), not this client.
 */
export const authClient = createAuthClient({ basePath: '/api/auth' })
