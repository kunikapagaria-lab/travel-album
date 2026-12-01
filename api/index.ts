import { handle } from 'hono/vercel'
import app from '../server/app.js'

/**
 * Vercel entry (Node.js runtime). vercel.json rewrites every /api/* path here.
 * If hono/vercel misbehaves on the Node runtime, switch to @hono/node-server/vercel
 * (confirm on the first deploy, per spec 0001).
 */
const handler = handle(app)

export const GET = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
