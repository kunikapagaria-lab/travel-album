import { photoUrl, type CoverPhoto } from '../../shared/schema/photo'
import { useDeviceCoverUrl } from '@/lib/device-db'

/**
 * What a cover shows on top of its gradient (spec 0008, AC-11): your own
 * photo on this device, else the group's place photo, else nothing (the
 * gradient preset). Public screens never pass a device photo.
 */
export type CoverImage =
  | { kind: 'place'; photo: CoverPhoto }
  | { kind: 'device'; url: string }
  /** A photo bundled with the app (the opening screen scenery). */
  | { kind: 'static'; url: string }

/** Widths offered to the browser; it picks one for the element size and pixel ratio (capped at 2400). */
const WIDTHS = [480, 768, 1080, 1440, 1920, 2400] as const

export function placeImage(photo: CoverPhoto | null | undefined): CoverImage | null {
  return photo ? { kind: 'place', photo } : null
}

export function coverSrc(image: CoverImage): { src: string; srcSet?: string } {
  if (image.kind !== 'place') return { src: image.url }
  const base = image.photo.baseUrl
  if (image.photo.provider === 'wikimedia') return { src: base }
  return {
    src: photoUrl(base, 1080),
    srcSet: WIDTHS.map((w) => `${photoUrl(base, w)} ${w}w`).join(', '),
  }
}

/** The place photo's credit, when the cover shows one (device photos need none). */
export function coverCredit(image: CoverImage | null | undefined): CoverPhoto['credit'] | null {
  return image?.kind === 'place' ? image.photo.credit : null
}

/** For `view-transition-name`: the cover grows from a card into its trip (AC-10). */
export function coverTransitionName(tripId: string): string {
  return `cover-${tripId.replace(/[^a-zA-Z0-9_-]/g, '')}`
}

/**
 * The cover image a trip shows on your screens (AC-11): your own photo on
 * this device, else the group's place photo, else null (the gradient).
 * Public screens use `placeImage` instead and never read the device.
 */
export function useTripCover(tripId: string, coverPhoto: CoverPhoto | null | undefined): CoverImage | null {
  const deviceUrl = useDeviceCoverUrl(tripId || null)
  // Not read from the phone yet: show the gradient, never the place photo that your own photo is about to replace.
  if (deviceUrl === undefined) return null
  if (deviceUrl) return { kind: 'device', url: deviceUrl }
  return placeImage(coverPhoto)
}
