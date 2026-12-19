import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react'
import * as React from 'react'
import { Cover } from '@/components/cover'
import { PhotoCredit } from '@/components/photo-credit'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { placeImage } from '@/lib/cover-image'
import { STACK_MESSAGES, type StackStatus } from '@/lib/place-photos'
import { cn } from '@/lib/utils'
import type { CoverPhoto } from '../../shared/schema/photo'

type PhotoStackProps = {
  photos: readonly CoverPhoto[]
  status: StackStatus
  index: number
  onIndexChange: (index: number) => void
  /** The gradient shown when there is no photo. */
  fallbackCover: string
  className?: string
}

const SWIPE_PX = 48

/**
 * A stack of place photos to flick through (spec 0008, AC-13, AC-20): the
 * current photo on top, the next two peeking out behind it. Swipe, the arrow
 * buttons, or Left and Right keys move through it. The credit sits under the
 * photo on top. With nothing to show, the gradient and a short reason.
 */
export function PhotoStack({ photos, status, index, onIndexChange, fallbackCover, className }: PhotoStackProps) {
  const start = React.useRef<number | null>(null)
  const count = photos.length
  const current = photos[index] ?? null
  const move = (delta: number) => {
    if (count === 0) return
    onIndexChange((index + delta + count) % count)
  }

  if (status === 'loading') {
    return (
      <div role="status" aria-label="Finding photos" className={cn('flex flex-col items-center gap-3', className)}>
        <Skeleton className="aspect-[4/5] w-full max-w-[22rem] rounded-xl" />
        <Skeleton className="h-6 w-48 rounded-full" />
      </div>
    )
  }

  if (!current) {
    const message = status === 'ok' ? STACK_MESSAGES.empty : STACK_MESSAGES[status]
    return (
      <div className={cn('flex flex-col items-center gap-3', className)}>
        <Cover
          cover={fallbackCover}
          className="grid aspect-[4/5] w-full max-w-[22rem] place-items-center rounded-xl p-6"
        >
          <p className="flex flex-col items-center gap-2 text-center text-body text-on-cover">
            <ImageOff className="size-6" strokeWidth={1.5} aria-hidden />
            {message}
          </p>
        </Cover>
        <p className="text-body-sm text-muted-foreground">The colour cover is used until a photo is picked.</p>
      </div>
    )
  }

  const behind = [1, 2].map((d) => photos[(index + d) % count]).filter((p, i) => count > i + 1 && p)

  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      <div
        role="group"
        aria-roledescription="photo stack"
        aria-label={`Photo ${index + 1} of ${count}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          else if (e.key === 'ArrowLeft') move(-1)
          else return
          e.preventDefault()
        }}
        onPointerDown={(e) => {
          start.current = e.clientX
        }}
        onPointerUp={(e) => {
          if (start.current === null) return
          const dx = e.clientX - start.current
          start.current = null
          if (Math.abs(dx) >= SWIPE_PX) move(dx < 0 ? 1 : -1)
        }}
        onPointerCancel={() => (start.current = null)}
        className="relative aspect-[4/5] w-full max-w-[22rem] touch-pan-y rounded-xl outline-offset-4 select-none focus-visible:outline-2 focus-visible:outline-ring"
      >
        {behind
          .slice()
          .reverse()
          .map((p, i, arr) => {
            const depth = arr.length - i
            return (
              <Cover
                key={p!.photoId}
                aria-hidden
                cover={fallbackCover}
                image={placeImage(p)}
                fade={false}
                sizes="22rem"
                className="absolute inset-0 rounded-xl opacity-60 shadow-float transition-transform duration-[var(--duration-slow)] ease-out"
                style={{ transform: `translateY(${-depth * 14}px) scale(${1 - depth * 0.05})` }}
              />
            )
          })}
        <Cover
          key={current.photoId}
          cover={fallbackCover}
          image={placeImage(current)}
          sizes="22rem"
          priority
          className="absolute inset-0 flex flex-col justify-end rounded-xl p-4 shadow-float"
        >
          <span className="text-label">{current.place}</span>
          {current.alt && (
            <span className="mt-1 line-clamp-2 text-body-sm text-on-cover/90 first-letter:uppercase">
              {current.alt}
            </span>
          )}
        </Cover>
      </div>
      <div className="flex w-full max-w-[22rem] items-center justify-between gap-2">
        <Button
          size="icon"
          variant="secondary"
          aria-label="Previous photo"
          disabled={count < 2}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span aria-live="polite" className="text-body-sm text-muted-foreground tabular-nums">
          {index + 1} / {count}
        </span>
        <Button size="icon" variant="secondary" aria-label="Next photo" disabled={count < 2} onClick={() => move(1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div className="on-cover rounded-full">
        <PhotoCredit credit={current.credit} />
      </div>
    </div>
  )
}
