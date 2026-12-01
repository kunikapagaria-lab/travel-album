import * as React from 'react'
import { Cover } from '@/components/cover'
import { coverSrc, type CoverImage } from '@/lib/cover-image'
import { cn } from '@/lib/utils'

const keyOf = (image: CoverImage) => (image.kind === 'place' ? image.photo.photoId : image.url)

/**
 * A fixed full screen photo that crossfades when the image changes (spec 0008,
 * AC-18): the new photo fades in over the old one, then the old one goes. The
 * gradient shows under everything while nothing has loaded. Instant under
 * reduced motion. Decorative.
 */
export function PhotoBackdrop({
  cover,
  image,
  dim = 'normal',
  style,
}: {
  cover: string
  image: CoverImage | null
  /** `strong` for screens with a lot of text over the photo. */
  dim?: 'normal' | 'strong'
  style?: React.CSSProperties
}) {
  const [layers, setLayers] = React.useState<{ image: CoverImage; loaded: boolean }[]>([])
  const current = image ? keyOf(image) : null

  // A new image goes on top of the last one (state adjusted while rendering, no effect needed).
  const [seen, setSeen] = React.useState<string | null>(null)
  if (current !== seen) {
    setSeen(current)
    if (image) setLayers((old) => [...old.slice(-1), { image, loaded: false }])
  }

  const onLoad = (key: string) => {
    setLayers((old) => old.map((l) => (keyOf(l.image) === key ? { ...l, loaded: true } : l)))
    // Drop the photo underneath once the new one has faded in.
    window.setTimeout(() => setLayers((old) => (old.length > 1 && keyOf(old.at(-1)!.image) === key ? old.slice(-1) : old)), 600)
  }

  return (
    <div aria-hidden className="fixed inset-0 -z-10" style={style}>
      <Cover cover={cover} fade={false} className="absolute inset-0" />
      {layers.map(({ image: img, loaded }) => {
        const { src, srcSet } = coverSrc(img)
        const k = keyOf(img)
        return (
          <img
            key={k}
            src={src}
            srcSet={srcSet}
            sizes="100vw"
            alt=""
            decoding="async"
            onLoad={() => onLoad(k)}
            className={cn(
              'absolute inset-0 size-full object-cover transition-opacity duration-[var(--duration-slow)] ease-out motion-reduce:transition-none',
              loaded ? 'opacity-100' : 'opacity-0',
            )}
          />
        )
      })}
      <div className={cn('absolute inset-0', dim === 'strong' ? 'bg-scrim/60' : 'bg-scrim/40')} />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-scrim/70 to-transparent" />
    </div>
  )
}

/** A dark glassy panel over a photo (spec 0008): scrim, blur and a hairline edge, tokens only. */
export function GlassPanel({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-on-cover/15 bg-scrim/80 p-5 text-on-cover shadow-float supports-[backdrop-filter]:bg-scrim/55 supports-[backdrop-filter]:backdrop-blur-xl sm:p-6',
        className,
      )}
      {...props}
    />
  )
}
