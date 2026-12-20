import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Port the local Hono API listens on (server/dev.ts). Vite proxies /api to it,
// so the app and API share one origin locally, just like production.
const API_PORT = Number(process.env.API_PORT ?? 8787)

// The app version for the saved cache's buster (spec 0011): package version plus build time,
// so every deploy counts as a new version and never reads an older saved cache.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const APP_VERSION = `${pkg.version}+${Date.now().toString(36)}`

/**
 * The text reader for photos (spec 0021) is served from this site, not a CDN: its worker, the engine and the
 * English language data are copied from node_modules to /ocr/ (in dev and in the build), so nothing about a
 * ticket leaves the phone and the reader works offline once used.
 */
function ocrFiles(): Plugin {
  const require = createRequire(import.meta.url)
  const tesseract = dirname(require.resolve('tesseract.js/package.json'))
  const core = dirname(createRequire(join(tesseract, 'package.json')).resolve('tesseract.js-core/package.json'))
  const data = join(dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int')
  const files: Record<string, string> = {
    'worker.min.js': join(tesseract, 'dist/worker.min.js'),
    'tesseract-core-lstm.wasm.js': join(core, 'tesseract-core-lstm.wasm.js'),
    'tesseract-core-simd-lstm.wasm.js': join(core, 'tesseract-core-simd-lstm.wasm.js'),
    'tesseract-core-relaxedsimd-lstm.wasm.js': join(core, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
    'eng.traineddata.gz': join(data, 'eng.traineddata.gz'),
  }
  return {
    name: 'ocr-files',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const file = files[(req.url ?? '').split('?')[0]!.replace(/^\//, '')]
        if (!file) return next()
        res.setHeader('Content-Type', file.endsWith('.gz') ? 'application/gzip' : 'text/javascript')
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(file) })
    },
  }
}

/**
 * The itinerary PDF's fonts (spec 0025) are served from this site, not a CDN: Noto Sans for English and
 * Noto Sans Devanagari for Hindi are copied from node_modules to /pdf-fonts/ (in dev and in the build), so
 * the PDF works offline once it has been made one time.
 */
function pdfFonts(): Plugin {
  const require = createRequire(import.meta.url)
  const latin = join(dirname(require.resolve('@fontsource/noto-sans/package.json')), 'files')
  const deva = join(dirname(require.resolve('@fontsource/noto-sans-devanagari/package.json')), 'files')
  const files: Record<string, string> = {}
  for (const w of ['400', '700']) {
    files[`noto-sans-latin-${w}-normal.woff`] = join(latin, `noto-sans-latin-${w}-normal.woff`)
    files[`noto-sans-devanagari-devanagari-${w}-normal.woff`] = join(deva, `noto-sans-devanagari-devanagari-${w}-normal.woff`)
  }
  return {
    name: 'pdf-fonts',
    configureServer(server) {
      server.middlewares.use('/pdf-fonts', (req, res, next) => {
        const file = files[(req.url ?? '').split('?')[0]!.replace(/^\//, '')]
        if (!file) return next()
        res.setHeader('Content-Type', 'font/woff')
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files)) this.emitFile({ type: 'asset', fileName: `pdf-fonts/${name}`, source: readFileSync(file) })
    },
  }
}

export default defineConfig({
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
  },
  plugins: [
    // The router plugin must run before the React plugin.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    ocrFiles(),
    pdfFonts(),
    VitePWA({
      strategies: 'generateSW',
      // A new version installs and takes over by itself; src/components/app-updater.tsx checks for it and reloads once.
      registerType: 'autoUpdate',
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
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2}', 'scenery/*.webp', 'places/countries.json', 'places/search.json'],
        // Inter ships every alphabet in one CSS file; precache only the latin font (spec 0003, AC-4).
        // The /dev/ui showcase chunk is never requested in production, so don't precache it either.
        globIgnores: [
          '**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,latin-ext}-wght-normal-*.woff2',
          '**/dev.ui-*.js',
          // The photo reader is big and used rarely: cached when first used, not at install.
          'ocr/**',
          // The PDF maker and its fonts are cached when first used too (spec 0025, AC-14).
          'pdf-fonts/**',
          '**/pdfmake-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'ocr', cacheableResponse: { statuses: [200] } },
          },
          {
            // The PDF maker's code and fonts, so a PDF can be made with no signal after the first time (spec 0025, AC-14).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/pdf-fonts/') || /\/assets\/pdfmake-[^/]*\.js$/.test(url.pathname)),
            handler: 'CacheFirst',
            options: { cacheName: 'pdf', cacheableResponse: { statuses: [200] } },
          },
          {
            // A country's states load when you open it on the wheel, then stay for offline (spec 0008, AC-24).
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/places/states/') || (sameOrigin && url.pathname.startsWith('/places/cities/')),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'place-states', expiration: { maxEntries: 600 } },
          },
          {
            // Place photos you have seen stay available with no signal (spec 0008, AC-24).
            // Pictures drawn on a page only. A script's own fetch (the PDF's cover) must not get an opaque cached copy.
            urlPattern: ({ url, request }) => request.destination === 'image' && (url.origin === 'https://images.unsplash.com' || url.origin === 'https://upload.wikimedia.org'),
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
