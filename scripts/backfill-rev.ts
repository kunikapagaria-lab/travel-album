/**
 * Gives every trip saved before spec 0011 a revision of 1. Idempotent: trips
 * that already have one are left alone. Asks first, because local dev and
 * production share one database.
 *
 * Usage: pnpm db:backfill-rev            (asks first)
 *        pnpm db:backfill-rev --yes      (skips the question)
 */
import { createInterface } from 'node:readline/promises'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}

const { db, mongoClient } = await import('../server/db.js')
const { trips } = await import('../server/collections.js')

async function confirm(missing: number): Promise<boolean> {
  if (process.argv.includes('--yes')) return true
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(
    `Set rev to 1 on ${missing} trips in database "${db.databaseName}" (shared by dev and prod)? [y/N] `,
  )
  rl.close()
  return answer.trim().toLowerCase() === 'y'
}

try {
  const filter = { rev: { $exists: false } }
  const missing = await trips.countDocuments(filter)
  if (missing === 0) {
    console.log('Every trip already has a revision. Nothing to do.')
  } else if (await confirm(missing)) {
    const r = await trips.updateMany(filter, { $set: { rev: 1 } })
    console.log(`Set rev on ${r.modifiedCount} trips.`)
  } else {
    console.log('Cancelled.')
  }
} finally {
  await mongoClient.close()
}
