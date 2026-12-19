import { attachDatabasePool } from '@vercel/functions'
import { MongoClient, type Db } from 'mongodb'
import { env } from './env.js'

/**
 * One MongoClient per function instance, created at module scope and reused
 * across requests (never per request). The driver connects lazily on first use.
 */
export const mongoClient = new MongoClient(env.MONGODB_URI, {
  // Serverless: each Vercel instance has its own small pool, and Atlas M0 caps connections.
  maxPoolSize: 5,
  // Keep no warm connections when idle, and release unused ones quickly.
  minPoolSize: 0,
  maxIdleTimeMS: 15_000,
  // Fail fast when Atlas is unreachable instead of hanging the request.
  serverSelectionTimeoutMS: 5_000,
  appName: 'trip-album',
})

// Lets Vercel close idle connections cleanly before an instance is suspended.
// Outside Vercel this does nothing.
attachDatabasePool(mongoClient)

export const db: Db = mongoClient.db(env.MONGODB_DB)

/** Pings the database. Used by the health route. On failure it says what kind of error, and logs the whole error for the host's logs. */
export async function pingDb(): Promise<{ up: true } | { up: false; reason: string }> {
  try {
    await db.command({ ping: 1 })
    return { up: true }
  } catch (e) {
    console.error('Database ping failed:', e)
    const err = e as { name?: string; code?: string | number; codeName?: string }
    const reason = [err.name ?? 'Error', err.codeName ?? err.code].filter((x) => x !== undefined).join(' ')
    return { up: false, reason }
  }
}
