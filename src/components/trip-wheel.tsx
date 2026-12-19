import * as React from 'react'
import { wheelIndex, wheelPose, wheelScrollTop, WHEEL_ITEM, WHEEL_RADIUS } from '@/lib/trip-wheel'

type WheelTrip = { id: string; name: string }

/**
 * Your trips on a half circle hugging the left edge. Each name points outward
 * along the circle; the one in the middle is chosen and biggest. The list is an
 * ordinary scroll list that snaps one name at a time, so touch, mouse wheel and
 * keyboard all work. Tapping the middle name opens it; tapping another turns it
 * to the middle.
 */
export function TripWheel({
  trips,
  activeId,
  onActiveChange,
  onOpen,
}: {
  trips: readonly WheelTrip[]
  activeId: string
  onActiveChange: (id: string) => void
  onOpen: (id: string) => void
}) {
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const itemRefs = React.useRef<(HTMLLIElement | null)[]>([])
  const lastIndex = React.useRef(-1)
  const frame = React.useRef(0)
  const [size, setSize] = React.useState({ width: 0, height: 0 })
  const { width, height } = size
  // Where the chosen name starts: far enough in that the circle's arc shows to its left.
  const gutter = Math.round(Math.min(220, Math.max(96, width * 0.3)))
  const [index, setIndex] = React.useState(0)
  const idsRef = React.useRef(trips)
  const changeRef = React.useRef(onActiveChange)
  React.useEffect(() => {
    idsRef.current = trips
    changeRef.current = onActiveChange
  })

  const pose = React.useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const position = el.scrollTop / WHEEL_ITEM
    itemRefs.current.forEach((node, i) => {
      if (!node) return
      const p = wheelPose(i - position)
      node.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${p.angle}rad) scale(${p.scale})`
      node.style.opacity = String(p.opacity)
      node.style.pointerEvents = p.opacity === 0 ? 'none' : ''
    })
    const index = wheelIndex(el.scrollTop, idsRef.current.length)
    if (index !== lastIndex.current) {
      lastIndex.current = index
      setIndex(index)
      const trip = idsRef.current[index]
      if (trip) changeRef.current(trip.id)
    }
  }, [])

  // Measure the wheel so the first and last names can reach the middle.
  React.useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Open on the chosen trip, then keep every name on the circle.
  React.useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || height === 0 || width === 0) return
    const at = Math.max(
      0,
      idsRef.current.findIndex((t) => t.id === activeId),
    )
    el.scrollTop = wheelScrollTop(at)
    pose()
    // Only when the size or the list changes: later changes come from turning the wheel.
  }, [height, width, trips.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // When the chosen trip is changed from outside (search), turn the wheel to it.
  React.useEffect(() => {
    const target = idsRef.current.findIndex((t) => t.id === activeId)
    if (target >= 0 && target !== lastIndex.current && lastIndex.current >= 0) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      scrollRef.current?.scrollTo({ top: wheelScrollTop(target), behavior: calm ? 'auto' : 'smooth' })
    }
  }, [activeId])

  const onScroll = () => {
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        pose()
      })
    }
  }
  React.useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const turnTo = (index: number) => {
    const clamped = Math.min(trips.length - 1, Math.max(0, index))
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scrollRef.current?.scrollTo({ top: wheelScrollTop(clamped), behavior: calm ? 'auto' : 'smooth' })
  }

  const at = Math.max(
    0,
    trips.findIndex((t) => t.id === activeId),
  )
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') turnTo(at + 1)
    else if (e.key === 'ArrowUp') turnTo(at - 1)
    else if (e.key === 'Home') turnTo(0)
    else if (e.key === 'End') turnTo(trips.length - 1)
    else return
    e.preventDefault()
  }

  const padding = Math.max(0, (height - WHEEL_ITEM) / 2)
  // The thin circle the names sit on: its right edge is just left of the middle name.
  const circle = {
    width: WHEEL_RADIUS * 2,
    height: WHEEL_RADIUS * 2,
    left: gutter - 10 - WHEEL_RADIUS * 2,
    top: height / 2 - WHEEL_RADIUS,
  }

  return (
    <div className="relative min-h-72 flex-1 overflow-hidden">
      {height > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-full border border-on-cover/30"
          style={circle}
        />
      )}
      {height > 0 && trips.length > 1 && (
        // A thin track on the right with a handle that follows the wheel.
        <div
          aria-hidden
          className="pointer-events-none absolute top-[12%] right-3 bottom-[12%] w-0.5 rounded-full bg-on-cover/15"
        >
          <span
            className="absolute left-1/2 h-9 w-2.5 -translate-x-1/2 rounded-full bg-on-cover/80 transition-[top] duration-(--duration-base)"
            style={{ top: `calc((100% - 2.25rem) * ${index / (trips.length - 1)})` }}
          />
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ touchAction: 'pan-y' }}
      >
        <ul aria-label="Your trips" onKeyDown={onKeyDown} style={{ paddingBlock: padding }}>
          {trips.map((trip, i) => {
            const active = trip.id === activeId
            return (
              <li
                key={trip.id}
                ref={(node) => {
                  itemRefs.current[i] = node
                }}
                className="snap-center will-change-transform"
                style={{ height: WHEEL_ITEM, paddingLeft: gutter, transformOrigin: `${gutter}px 50%` }}
              >
                <button
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  aria-label={active ? `${trip.name}, open this album` : `${trip.name}, turn the wheel to this trip`}
                  onClick={() => (active ? onOpen(trip.id) : turnTo(i))}
                  style={{ maxWidth: Math.max(60, (width - gutter - 24) / 1.9) }}
                  className="flex h-full items-center truncate rounded-sm text-left font-display text-[1.6rem] leading-none text-on-cover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  <span className="truncate">{trip.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
