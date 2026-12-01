/**
 * Local API server: runs the Hono app on Node in watch mode (pnpm dev:api).
 * Vite proxies /api to this port, so open the app at http://localhost:5173.
 */
try {
  process.loadEnvFile('.env')
} catch {
  // No .env file: rely on variables already set in the shell.
}

// Imported after the env file loads, because server/env.ts validates on import.
const { serve } = await import('@hono/node-server')
const { default: app } = await import('./app.js')

const port = Number(process.env.API_PORT ?? 8787)
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}/api (proxied from http://localhost:5173/api)`)
})
