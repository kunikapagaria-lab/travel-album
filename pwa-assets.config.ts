import { defineConfig } from '@vite-pwa/assets-generator/config'

// The icon is full bleed (its own background fills the square), so nothing is padded except the maskable one,
// which keeps the art inside the safe zone that Android crops to a circle or squircle.
const background = '#0f2a30'

export default defineConfig({
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [512], padding: 0.08, resizeOptions: { background, fit: 'contain' } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background, fit: 'contain' } },
  },
  images: ['public/favicon.svg'],
})
