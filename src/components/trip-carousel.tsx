import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type TripCarouselProps<T> = {
  items: readonly T[]
  /** Stable key per item. */
  getKey: (item: T) => string
  /** Renders one card. `focused` is the snapped card. */
  renderItem: (item: T, state: { focused: boolean; index: number }) => React.ReactNode
  /** Rendered after the last item (the "New trip" card). */
  trailing?: React.ReactNode
  /** Which item to centre on first. */
  initialIndex?: number
  /** Names the list for screen readers. */
  label: string
  className?: string
}

const DRAG_THRESHOLD = 6
const WHEEL_STEP = 40
const WHEEL_LOCK_MS = 320

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * A sideways row of tall cards on native scroll snap (spec 0008, AC-6, AC-7).
 * The browser gives momentum on phones and trackpads. On top: mouse drag,
 * a vertical mouse wheel moves one card, arrow buttons from 768px, and Left
 * and Right keys. The snapped card is full size; its neighbours are smaller
 * and dimmed (no scaling under reduced motion).
 */
export function TripCarousel<T>({
  items,
  getKey,
  renderItem,
  trailing,
  initialIndex = 0,
  label,
  className,
}: TripCarouselProps<T>) {
  const listRef = React.useRef<HTMLUListElement>(null)
  const [focused, setFocused] = React.useState(initialIndex)
  const [dragging, setDragging] = React.useState(false)
  const count = items.length + (trailing ? 1 : 0)
  // Latest values for the native wheel listener and the drag end, kept in sync after each render.
  const goRef = React.useRef<(delta: number) => number>(() => 0)
  const focusedRef = React.useRef(focused)

  const slides = React.useCallback(
    () => Array.from(listRef.current?.querySelectorAll<HTMLLIElement>(':scope > li') ?? []),
    [],
  )

  /** Scrolls so slide `i` sits in the middle. */
  const scrollToIndex = React.useCallback(
    (i: number, smooth: boolean) => {
      const list = listRef.current
      const slide = slides()[Math.max(0, Math.min(count - 1, i))]
      if (!list || !slide) return
      const left = slide.offsetLeft - (list.clientWidth - slide.offsetWidth) / 2
      list.scrollTo({ left, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' })
    },
    [count, slides],
  )

  // Open centred on the chosen card, without animation.
  React.useLayoutEffect(() => {
    scrollToIndex(initialIndex, false)
    // Only on first layout: later changes come from the person scrolling.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Track which slide is closest to the centre.
  React.useEffect(() => {
    const list = listRef.current
    if (!list) return
    let frame = 0
    const update = () => {
      frame = 0
      const centre = list.scrollLeft + list.clientWidth / 2
      let best = 0
      let bestDist = Infinity
      slides().forEach((s, i) => {
        const d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - centre)
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      })
      setFocused(best)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    list.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      list.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [slides])

  const go = React.useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(count - 1, focused + delta))
      scrollToIndex(next, true)
      return next
    },
    [count, focused, scrollToIndex],
  )

  React.useLayoutEffect(() => {
    goRef.current = go
    focusedRef.current = focused
  })

  // A vertical mouse wheel moves one card at a time; sideways trackpad swipes scroll natively.
  React.useEffect(() => {
    const list = listRef.current
    if (!list) return
    let acc = 0
    let lockedUntil = 0
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || e.ctrlKey) return
      const atStart = list.scrollLeft <= 1
      const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1
      // At either end, let the page scroll as usual.
      if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return
      e.preventDefault()
      const now = performance.now()
      if (now < lockedUntil) return
      acc += e.deltaY
      if (Math.abs(acc) >= WHEEL_STEP) {
        goRef.current(acc > 0 ? 1 : -1)
        acc = 0
        lockedUntil = now + WHEEL_LOCK_MS
      }
    }
    list.addEventListener('wheel', onWheel, { passive: false })
    return () => list.removeEventListener('wheel', onWheel)
  }, [])

  // Mouse drag (touch and pen scroll natively).
  const drag = React.useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !listRef.current) return
    drag.current = { x: e.clientX, left: listRef.current.scrollLeft, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    const list = listRef.current
    if (!d || !list) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < DRAG_THRESHOLD) return
    if (!d.moved) {
      d.moved = true
      setDragging(true)
      list.setPointerCapture(e.pointerId)
    }
    list.scrollLeft = d.left - dx
  }
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    listRef.current?.releasePointerCapture(e.pointerId)
    setDragging(false)
    // Snap to the nearest card once snapping is back on.
    requestAnimationFrame(() => scrollToIndex(focusedRef.current, true))
    // Swallow the click that ends a drag, so it doesn't open a trip.
    const block = (ev: MouseEvent) => {
      ev.preventDefault()
      ev.stopPropagation()
    }
    window.addEventListener('click', block, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', block, { capture: true }), 0)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = go(e.key === 'ArrowRight' ? 1 : -1)
    slides()[next]?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
  }

  return (
    <div className={cn('relative', className)}>
      <ul
        ref={listRef}
        aria-label={label}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn(
          'scrollbar-none flex gap-4 overflow-x-auto overscroll-x-contain py-6 [--card-w:min(78vw,24rem)] sm:gap-6',
          // Padding lets the first and last card sit in the middle.
          'px-[calc((100%-var(--card-w))/2)]',
          dragging ? 'cursor-grabbing snap-none select-none' : 'snap-x snap-mandatory md:cursor-grab',
        )}
      >
        {items.map((item, index) => (
          <Slide key={getKey(item)} focused={index === focused}>
            {renderItem(item, { focused: index === focused, index })}
          </Slide>
        ))}
        {trailing && <Slide focused={focused === items.length}>{trailing}</Slide>}
      </ul>
      <div className="pointer-events-none absolute inset-0 hidden px-gutter items-center justify-between md:flex">
        <Button
          size="icon"
          variant="secondary"
          aria-label="Previous trip"
          className="pointer-events-auto shadow-float"
          disabled={focused <= 0}
          onClick={() => go(-1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          aria-label="Next trip"
          className="pointer-events-auto shadow-float"
          disabled={focused >= count - 1}
          onClick={() => go(1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  )
}

function Slide({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  return (
    <li
      data-focused={focused || undefined}
      className={cn(
        'w-[var(--card-w)] shrink-0 snap-center transition-[transform,opacity] duration-[var(--duration-slow)] ease-out',
        'motion-safe:scale-[0.92] motion-safe:opacity-70 motion-safe:data-[focused]:scale-100 motion-safe:data-[focused]:opacity-100',
      )}
    >
      {children}
    </li>
  )
}
