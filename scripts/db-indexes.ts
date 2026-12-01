/**
 * Creates the indexes the app needs (server/indexes.ts). Idempotent: safe to run again.
 * Asks for confirmation first, because local dev and production share one database.
 *
 * Usage: pnpm db:indexes            (asks first)
 *        pnpm db:indexes --yes      (skips the question)
 */
import { createInterface } from 'node:readline/promises'

try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}

const { db, mongoClient } = await import('../server/db.js')
const { ensureIndexes, INDEXES } = await import('../server/indexes.js')

async function confirm(): Promise<boolean> {
  if (process.argv.includes('--yes')) return true
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(
    `Create indexes in database "${db.databaseName}" (shared by dev and prod)? [y/N] `,
  )
  rl.close()
  return answer.trim().toLowerCase() === 'y'
}

try {
  if (Object.keys(INDEXES).length === 0) {
    console.log('No indexes defined yet. Nothing to do.')
  } else if (await confirm()) {
    for (const name of await ensureIndexes(db)) console.log(`  ${name}`)
    console.log('Indexes are in place.')
  } else {
    console.log('Cancelled.')
  }
} finally {
  await mongoClient.close()
}
