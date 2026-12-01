import { withUtm, type CoverPhoto } from '../../shared/schema/photo'
import type { CoverImage } from '@/lib/cover-image'

/**
 * The bundled opening screen scenery (spec 0008, AC-1, AC-4): shown signed
 * out, and signed in when there is no trip photo or background of your own.
 * Precached, so it works offline. To change it, swap the file and this credit.
 *
 * "Hiker in silhouette on a rocky ridge" by NEOM, free under the Unsplash License
 * (unsplash.com/photos/0SUho_B0nus), saved at 2400px as WebP.
 */
export const SCENERY: CoverImage = { kind: 'static', url: '/scenery/opening.webp' }

export const SCENERY_CREDIT: CoverPhoto['credit'] = {
  name: 'NEOM',
  profileUrl: withUtm('https://unsplash.com/@neom'),
  photoUrl: withUtm('https://unsplash.com/photos/hiker-in-silhouette-on-rocky-ridge-0SUho_B0nus'),
}

/** The cover key behind the scenery while it loads, the closest gradient to its golden dusk. */
export const SCENERY_FALLBACK_COVER = 'sunrise'
