import * as React from 'react'
import { coverSrc, type CoverImage } from '@/lib/cover-image'
import { COVER_FADE, COVER_GRAIN, coverBackground, coverStyle } from '@/lib/covers'
import { cn } from '@/lib/utils'

type CoverProps = React.ComponentProps<'div'> & {
  /** The trip's cover key. Unknown or missing renders dusk. Shown whenever there is no photo, and while one loads. */
  cover: string | null | undefined
  /** A photo on top of the gradient (spec 0008): the place photo or your own. */
  image?: CoverImage | null
  /** How wide the cover renders, for picking an image size (an `img` `sizes` value). */
  sizes?: string
  /** Draw the bottom fade so text on the lower half is readable (default on). */
  fade?: boolean
  /** Load the photo before it scrolls into view (the screen's main cover). */
  priority?: boolean
}

/**
 * A cover: a soft mesh gradient (base color, blurred blobs, a light grain),
 * with an optional photo that fades in over it, and a dark bottom fade.
 * Children sit on top (use white or cream text).
 * Decorative: give the surrounding element the accessible name.
 */
export function Cover({
  cover,
  image,
  sizes = '100vw',
  fade = true,
  priority = false,
  className,
  children,
  style,
  ...props
}: CoverProps) {
  const s = coverStyle(cover)
  return (
    <div
      data-slot="cover"
      data-cover={cover ?? undefined}
      className={cn('on-cover relative isolate overflow-hidden text-on-cover', className)}
      // The base color sits on the container too, so the blurred layer's soft edges never show the page behind.
      style={{ backgroundColor: s.base, ...style }}
      {...props}
    >
      <div aria-hidden className="absolute inset-0 -z-10 scale-125 blur-2xl" style={coverBackground(s)} />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-[0.07] mix-blend-overlay"
        style={{ backgroundImage: COVER_GRAIN, backgroundSize: '160px 160px' }}
      />
      {image && (
        <CoverPhotoLayer
          key={image.kind === 'place' ? image.photo.photoId : image.url}
          image={image}
          sizes={sizes}
          priority={priority}
        />
      )}
      {fade && <div aria-hidden className="absolute inset-0 -z-10" style={{ backgroundImage: COVER_FADE }} />}
      {children}
    </div>
  )
}

/** The photo: its placeholder colour first, then the image fades in (AC-11). A failed load leaves the gradient. */
function CoverPhotoLayer({ image, sizes, priority }: { image: CoverImage; sizes: string; priority: boolean }) {
  const [state, setState] = React.useState<'loading' | 'loaded' | 'failed'>('loading')
  if (state === 'failed') return null
  const { src, srcSet } = coverSrc(image)
  return (
    <div
      aria-hidden
      className="absolute inset-0 -z-10"
      // The placeholder colour comes from the photo's data, not from a component literal.
      style={image.kind === 'place' ? { backgroundColor: image.photo.color } : undefined}
    >
      <img
        // A cached image renders visible on first paint instead of flashing opacity-0 until an effect runs.
        ref={(el) => {
          if (el?.complete && el.naturalWidth > 0) el.style.opacity = '1'
        }}
        src={src}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        alt=""
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        fetchPriority={priority ? 'high' : 'auto'}
        draggable={false}
        onLoad={() => setState('loaded')}
        onError={() => setState('failed')}
        className={cn(
          'size-full object-cover transition-opacity duration-[var(--duration-slow)] ease-out motion-reduce:transition-none',
          state === 'loaded' ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  )
}
