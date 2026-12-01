import * as React from 'react'
import { cn } from '@/lib/utils'

export interface WheelItem {
  key: string
  label: string
}

type DestinationWheelProps = {
  items: readonly WheelItem[]
  /** Which item to centre on first. */
  initialIndex?: number
  /** Called whenever a new item reaches the centre. */
  onCenterChange: (index: number) => void
  /** Tap on the centred item, or Enter. */
  onActivate: (index: number) => void
  /** A printable key while the wheel has focus (jumps into search). */
  onType?: (key: string) => void
  /** `large` for countries, `small` for a country's states. */
  size?: 'large' | 'small'
  /** Names the list for screen readers. */
  label: string
  className?: string
}

const ITEM_H = 64
/** Degrees of arc between neighbouring names. */
const STEP_DEG = 11

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The destination wheel (spec 0008, AC-15, AC-16, AC-26): a vertically
 * scrolling list that snaps to each name, drawn as a semicircle on the left.
 * The browser gives momentum and wheel or trackpad support; each name's arc
 * offset, size and fade come from its distance to the centre. It stays a
 * real listbox: the centred name is the active option, Up and Down move one,
 * Enter opens or picks it.
 */
export function DestinationWheel({
  items,
  initialIndex = 0,
  onCenterChange,
  onActivate,
  onType,
  size = 'large',
  label,
  className,
}: DestinationWheelProps) {
  const listRef = React.useRef<HTMLUListElement>(null)
  const id = React.useId()
  const [center, setCenter] = React.useState(initialIndex)
  const centerRef = React.useRef(initialIndex)
  const onCenterRef = React.useRef(onCenterChange)
  React.useLayoutEffect(() => {
    onCenterRef.current = onCenterChange
  })
  const radius = size === 'large' ? 420 : 320

  const paint = React.useCallback(() => {
    const list = listRef.current
    if (!list) return
    const mid = list.scrollTop + list.clientHeight / 2
    const children = list.children
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < children.length; i++) {
      const el = children[i] as HTMLElement
      const d = (el.offsetTop + ITEM_H / 2 - mid) / ITEM_H
      const ad = Math.abs(d)
      if (ad < bestDist) {
        bestDist = ad
        best = i
      }
      if (ad > 8) {
        el.style.opacity = '0'
        continue
      }
      const theta = (d * STEP_DEG * Math.PI) / 180
      // Along a circle whose centre sits off screen to the left.
      const x = radius * Math.cos(theta) - radius
      // The centred name is big; neighbours drop to about half, then keep shrinking.
      const label = el.firstElementChild as HTMLElement | null
      // Long names ("Andaman and Nicobar Islands") shrink to fit the width, so none runs off screen.
      const room = list.clientWidth - label!.offsetLeft - 16
      const fit = label && label.offsetWidth > room ? room / label.offsetWidth : 1
      const scale = Math.max(0.3, 1 / (1 + ad * 0.9)) * fit
      if (label) {
        label.style.transform = `translateX(${x}px) rotate(${d * STEP_DEG}deg) scale(${scale})`
        label.style.opacity = String(Math.max(0, 1 - ad * 0.18))
      }
      el.style.opacity = '1'
    }
    if (best !== centerRef.current) {
      centerRef.current = best
      setCenter(best)
      onCenterRef.current(best)
    }
  }, [radius])

  // Padding of half the wheel's height lets the first and last names reach the centre.
  const [pad, setPad] = React.useState(0)
  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => setPad(Math.max(0, list.clientHeight / 2 - ITEM_H / 2))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    return () => ro.disconnect()
  }, [])

  // Centre the starting item whenever the list itself changes (countries to states and back).
  const placedFor = React.useRef<readonly WheelItem[] | null>(null)
  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list || pad === 0) return
    if (placedFor.current !== items) {
      placedFor.current = items
      list.scrollTop = initialIndex * ITEM_H
      centerRef.current = -1
    }
    paint()
  }, [items, pad, initialIndex, paint])

  React.useEffect(() => {
    const list = listRef.current
    if (!list) return
    let frame = 0
    const onScroll = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          paint()
        })
    }
    list.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      list.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [paint])

  const scrollTo = (i: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, i))
    listRef.current?.scrollTo({ top: clamped * ITEM_H, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      scrollTo(centerRef.current + (e.key === 'ArrowDown' ? 1 : -1))
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      scrollTo(centerRef.current + (e.key === 'PageDown' ? 8 : -8))
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      scrollTo(e.key === 'Home' ? 0 : items.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onActivate(centerRef.current)
    } else if (onType && e.key.length === 1 && /\p{L}/u.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      onType(e.key)
    }
  }

  return (
    <div className={cn('relative min-h-72', className)}>
      {/* The semicircle's edge, drawn for the eye only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 rounded-full border border-on-cover/25"
        style={{ width: radius * 2, height: radius * 2, left: -radius * 2 + 36, marginTop: -radius }}
      />
      <ul
        ref={listRef}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={items[center] ? `${id}-${center}` : undefined}
        onKeyDown={onKeyDown}
        className="scrollbar-none absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        style={{ paddingBlock: pad }}
      >
        {items.map((item, i) => {
          const centred = i === center
          return (
            <li
              key={item.key}
              id={`${id}-${i}`}
              role="option"
              aria-selected={centred}
              onClick={() => (centred ? onActivate(i) : scrollTo(i))}
              className="flex snap-center items-center pl-16"
              style={{ height: ITEM_H }}
            >
              <span
                className={cn(
                  'origin-left cursor-pointer whitespace-nowrap font-display leading-none transition-colors duration-[var(--duration-fast)] will-change-transform',
                  size === 'large' ? 'text-display-xl' : 'text-display',
                  centred ? 'text-on-cover' : 'text-on-cover/70',
                )}
              >
                {item.label}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
