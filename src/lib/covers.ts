import type { CSSProperties } from 'react'
import { COVER_PRESETS, type CoverPreset } from '../../shared/schema/trip'

/**
 * Cover presets (spec 0003): soft mesh gradients, no image files. Since spec
 * 0008 they are the fallback under a trip's place photo (and your own photo on
 * this device), shown whenever there is no photo and while one loads.
 *
 * This is the one place in the app allowed to hold raw colors.
 */
export interface CoverBlob {
  color: string
  /** Center, as percentages of the cover's width and height. */
  x: number
  y: number
  /** Radius of the soft blob, as a percentage of the cover's larger side. */
  size: number
}

export interface CoverStyle {
  /** Human name for pickers and screen readers. */
  label: string
  base: string
  blobs: readonly CoverBlob[]
}

export const COVER_STYLES: Record<CoverPreset, CoverStyle> = {
  sunrise: {
    label: 'Sunrise',
    base: 'oklch(0.7 0.13 40)',
    blobs: [
      { color: 'oklch(0.86 0.09 60)', x: 18, y: 12, size: 70 },
      { color: 'oklch(0.64 0.17 28)', x: 85, y: 38, size: 65 },
      { color: 'oklch(0.84 0.13 85)', x: 45, y: 85, size: 60 },
    ],
  },
  ocean: {
    label: 'Ocean',
    base: 'oklch(0.36 0.1 252)',
    blobs: [
      { color: 'oklch(0.9 0.035 210)', x: 22, y: 10, size: 55 },
      { color: 'oklch(0.6 0.11 195)', x: 80, y: 30, size: 70 },
      { color: 'oklch(0.28 0.09 262)', x: 40, y: 90, size: 70 },
    ],
  },
  forest: {
    label: 'Forest',
    base: 'oklch(0.36 0.06 160)',
    blobs: [
      { color: 'oklch(0.82 0.02 180)', x: 78, y: 10, size: 55 },
      { color: 'oklch(0.58 0.1 132)', x: 20, y: 35, size: 65 },
      { color: 'oklch(0.3 0.05 165)', x: 60, y: 90, size: 70 },
    ],
  },
  mountain: {
    label: 'Mountain',
    base: 'oklch(0.46 0.05 250)',
    blobs: [
      { color: 'oklch(0.95 0.01 240)', x: 30, y: 8, size: 55 },
      { color: 'oklch(0.66 0.025 70)', x: 78, y: 48, size: 60 },
      { color: 'oklch(0.34 0.04 255)', x: 25, y: 88, size: 65 },
    ],
  },
  desert: {
    label: 'Desert',
    base: 'oklch(0.76 0.08 70)',
    blobs: [
      { color: 'oklch(0.88 0.06 85)', x: 25, y: 12, size: 60 },
      { color: 'oklch(0.6 0.13 40)', x: 80, y: 42, size: 65 },
      { color: 'oklch(0.72 0.08 10)', x: 28, y: 78, size: 60 },
    ],
  },
  city: {
    label: 'City',
    base: 'oklch(0.24 0.02 260)',
    blobs: [
      { color: 'oklch(0.78 0.15 70)', x: 72, y: 28, size: 50 },
      { color: 'oklch(0.52 0.08 240)', x: 22, y: 40, size: 60 },
      { color: 'oklch(0.62 0.14 40)', x: 85, y: 82, size: 40 },
    ],
  },
  snow: {
    label: 'Snow',
    base: 'oklch(0.86 0.045 232)',
    blobs: [
      { color: 'oklch(0.98 0.005 240)', x: 28, y: 12, size: 60 },
      { color: 'oklch(0.8 0.065 300)', x: 80, y: 45, size: 60 },
      { color: 'oklch(0.66 0.07 250)', x: 35, y: 90, size: 60 },
    ],
  },
  lagoon: {
    label: 'Lagoon',
    base: 'oklch(0.63 0.11 195)',
    blobs: [
      { color: 'oklch(0.84 0.1 185)', x: 22, y: 15, size: 60 },
      { color: 'oklch(0.88 0.06 85)', x: 82, y: 70, size: 50 },
      { color: 'oklch(0.45 0.09 220)', x: 30, y: 92, size: 60 },
    ],
  },
  dusk: {
    label: 'Dusk',
    base: 'oklch(0.3 0.09 285)',
    blobs: [
      { color: 'oklch(0.5 0.14 330)', x: 80, y: 22, size: 65 },
      { color: 'oklch(0.74 0.15 55)', x: 25, y: 55, size: 55 },
      { color: 'oklch(0.24 0.08 280)', x: 60, y: 92, size: 70 },
    ],
  },
  countryside: {
    label: 'Countryside',
    base: 'oklch(0.66 0.06 140)',
    blobs: [
      { color: 'oklch(0.84 0.06 230)', x: 72, y: 10, size: 60 },
      { color: 'oklch(0.86 0.09 90)', x: 25, y: 60, size: 60 },
      { color: 'oklch(0.5 0.07 145)', x: 75, y: 90, size: 60 },
    ],
  },
}

export const DEFAULT_COVER: CoverPreset = 'dusk'

export function isCoverPreset(key: string | null | undefined): key is CoverPreset {
  return !!key && (COVER_PRESETS as readonly string[]).includes(key)
}

/** The style for a stored key. Unknown or missing keys render as dusk instead of failing. */
export function coverStyle(key: string | null | undefined): CoverStyle {
  return COVER_STYLES[isCoverPreset(key) ? key : DEFAULT_COVER]
}

/**
 * Light film grain: SVG fractal noise as a data URI, blended over the gradient.
 * Pure CSS, works offline, no image file.
 */
export const COVER_GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.9 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

/**
 * Bottom fade, so white or cream text anywhere on the lower half passes 4.5:1
 * (AC-10). Measured over the brightest blob (snow white) at the midline:
 * 62% gives white 6.1:1 and cream 5.0:1. It only gets darker further down.
 */
export const COVER_FADE =
  'linear-gradient(to bottom, oklch(0.12 0.01 260 / 0) 15%, oklch(0.12 0.01 260 / 62%) 50%, oklch(0.12 0.01 260 / 80%) 100%)'

/** The gradient layers for a cover, as a CSS background. */
export function coverBackground(style: CoverStyle): CSSProperties {
  const blobs = style.blobs.map(
    (b) => `radial-gradient(circle at ${b.x}% ${b.y}%, ${b.color} 0%, transparent ${b.size}%)`,
  )
  return {
    backgroundColor: style.base,
    backgroundImage: blobs.join(', '),
  }
}
