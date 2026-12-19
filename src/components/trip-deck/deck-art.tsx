import type * as React from 'react'
import { coverSrc, useTripCover } from '@/lib/cover-image'
import { coverBackground, coverStyle } from '@/lib/covers'
import type { TripCard } from '../../../shared/schema/trip-api'

/** A trip's cover as plain image parts: a photo address, or the gradient to draw when there is none. */
export function useDeckArt(card: Pick<TripCard, 'id' | 'cover' | 'coverPhoto'>): {
  src: string | null
  srcSet?: string
  gradient: React.CSSProperties
} {
  const image = useTripCover(card.id, card.coverPhoto)
  const style = coverStyle(card.cover)
  const gradient = { backgroundColor: style.base, ...coverBackground(style) }
  if (!image) return { src: null, gradient }
  const { src, srcSet } = coverSrc(image)
  return { src, srcSet, gradient }
}
