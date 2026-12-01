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

/** Pings the database. Used by the health route. */
export async function pingDb(): Promise<boolean> {
  try {
    await db.command({ ping: 1 })
    return true
  } catch {
    return false
  }
}
