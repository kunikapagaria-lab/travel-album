import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Port the local Hono API listens on (server/dev.ts). Vite proxies /api to it,
// so the app and API share one origin locally, just like production.
const API_PORT = Number(process.env.API_PORT ?? 8787)

// The app version for the saved cache's buster (spec 0011): package version plus build time,
// so every deploy counts as a new version and never reads an older saved cache.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const APP_VERSION = `${pkg.version}+${Date.now().toString(36)}`

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
  },
  plugins: [
    // The router plugin must run before the React plugin.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Trip Album',
        short_name: 'Trip Album',
        description: 'Plan a trip with your group, use it on the road, keep the album.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // Dark first splash: a manifest cannot follow the theme (spec 0003).
        theme_color: '#16181c',
        background_color: '#16181c',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The service worker caches the app shell only. TanStack Query is the only data cache.
        // Never serve index.html for /api paths, or Google sign in breaks once installed.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2}', 'scenery/*.webp', 'places/countries.json', 'places/search.json'],
        // Inter ships every alphabet in one CSS file; precache only the latin font (spec 0003, AC-4).
        // The /dev/ui showcase chunk is never requested in production, so don't precache it either.
        globIgnores: [
          '**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,latin-ext}-wght-normal-*.woff2',
          '**/dev.ui-*.js',
        ],
        runtimeCaching: [
          {
            // A country's states load when you open it on the wheel, then stay for offline (spec 0008, AC-24).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/places/states/') || (sameOrigin && url.pathname.startsWith('/places/cities/')),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'place-states', expiration: { maxEntries: 600 } },
          },
          {
            // Place photos you have seen stay available with no signal (spec 0008, AC-24).
            urlPattern: ({ url }) => url.origin === 'https://images.unsplash.com' || url.origin === 'https://upload.wikimedia.org',
            handler: 'CacheFirst',
            options: {
              cacheName: 'unsplash-images',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // xfwd: send x-forwarded-for like Vercel does, so rate limits count per address (spec 0004).
      '/api': { target: `http://localhost:${API_PORT}`, changeOrigin: false, xfwd: true },
    },
  },
})
