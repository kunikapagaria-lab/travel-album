import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { useDeckArt } from '@/components/trip-deck/deck-art'
import { deckLines } from '@/components/trip-deck/deck-lines'
import { TripImmersive } from '@/components/trip-deck/trip-immersive'
import { clearReturn, returningTrip } from '@/components/trip-deck/trip-return'
import { stageBadge } from '@/lib/trip-home'
import type { TripCard } from '../../../shared/schema/trip-api'
import { formatDayRange, todayIst } from '../../../shared/time'
import './trip-deck.css'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** An ended trip's card can also be flicked up to open it. */
const FLICK_UP = 60

type TripDeckProps = {
  cards: readonly TripCard[]
  /** The card to centre first. */
  initialIndex: number
  /** The last slide, after the trips (the New trip card). */
  trailing?: React.ReactNode
  label: string
}

/**
 * The Trips deck: a sideways row on native scroll snap, where each card turns
 * and dims by how far it is from the middle (`--s`, `--d`), a backdrop takes on
 * the middle card's colours, and tapping the middle card opens it full screen.
 * Tapping a side card only brings it to the middle.
 */
export function TripDeck({ cards, initialIndex, trailing, label }: TripDeckProps) {
  const trackRef = React.useRef<HTMLUListElement>(null)
  const returningIndex = React.useMemo(() => {
    const id = returningTrip()
    return id ? cards.findIndex((c) => c.id === id) : -1
  }, [cards])
  const [active, setActive] = React.useState(() => (returningIndex >= 0 ? returningIndex : initialIndex))
  const [open, setOpen] = React.useState<{ card: TripCard; element: HTMLElement; returning?: boolean } | null>(null)
  const [awaitingReturn, setAwaitingReturn] = React.useState(() => returningIndex >= 0)
  const count = cards.length + (trailing ? 1 : 0)
  // Changes when the row holds different cards, as a search narrows it.
  const row = `${cards.map((c) => c.id).join()}:${count}`

  const slides = () => Array.from(trackRef.current?.children ?? []) as HTMLLIElement[]

  const scrollToIndex = React.useCallback((i: number, smooth: boolean) => {
    const track = trackRef.current
    const slide = track?.children[i] as HTMLElement | undefined
    if (!track || !slide) return
    const left = slide.offsetLeft + slide.offsetWidth / 2 - track.clientWidth / 2
    track.scrollTo({ left, behavior: smooth && !calm() ? 'smooth' : 'instant' })
  }, [])

  const measure = React.useCallback(() => {
    const track = trackRef.current
    if (!track) return
    const centre = track.scrollLeft + track.clientWidth / 2
    let nearest = 0
    let best = Infinity
    slides().forEach((slide, i) => {
      const offset = slide.offsetLeft + slide.offsetWidth / 2 - centre
      const s = clamp(offset / (slide.offsetWidth || 1), -1, 1)
      slide.style.setProperty('--s', s.toFixed(4))
      slide.style.setProperty('--d', Math.abs(s).toFixed(4))
      slide.style.zIndex = Math.abs(s) < 0.5 ? '2' : '1'
      if (Math.abs(offset) < best) {
        best = Math.abs(offset)
        nearest = i
      }
    })
    setActive(nearest)
  }, [])

  // Centre the starting card, then follow every scroll and resize, at most once a frame.
  React.useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return
    // Coming back from a trip: its card is in the middle, ready for the picture to land on.
    const home = cards.findIndex((c) => c.id === returningTrip())
    scrollToIndex(home >= 0 ? home : initialIndex, false)
    measure()
    if (home >= 0) {
      // The row is simply there, with no entrance of its own, so the card can be measured where it rests.
      slides().forEach((slide) => slide.getAnimations?.().forEach((a) => a.finish()))
      const element = slides()[home]?.querySelector<HTMLElement>('button')
      if (element) setOpen({ card: cards[home]!, element, returning: true })
    }
    let frame = 0
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          measure()
        })
    }
    track.addEventListener('scroll', schedule, { passive: true })
    const resized = new ResizeObserver(schedule)
    resized.observe(track)
    return () => {
      track.removeEventListener('scroll', schedule)
      resized.disconnect()
      cancelAnimationFrame(frame)
    }
    // Only on first layout and when the cards in the row change.
  }, [row]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => scrollToIndex(clamp(i, 0, count - 1), true)

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = clamp(active + (e.key === 'ArrowRight' ? 1 : -1), 0, count - 1)
    go(next)
    slides()[next]?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }

  return (
    <div className="deck mx-page-bleed">
      <Backdrop cards={cards} active={Math.min(active, cards.length - 1)} />
      <div className="flex flex-1 flex-col" style={awaitingReturn && !open ? { opacity: 0 } : undefined}>
        <Heading card={cards[active]} calmEntry={returningIndex >= 0} />
        <div className="deck-stage">
          <ul ref={trackRef} className="deck-track" aria-label={label} onKeyDown={onKeyDown}>
            {cards.map((card, i) => {
              const s = clamp(i - (returningIndex >= 0 ? returningIndex : initialIndex), -1, 1)
              return (
                <li
                  key={card.id}
                  className="deck-slide"
                  data-active={i === active || undefined}
                  style={
                    {
                      '--s': s,
                      '--d': Math.abs(s),
                      zIndex: s === 0 ? 2 : 1,
                      ...(returningIndex >= 0 ? { animation: 'none' } : undefined),
                    } as React.CSSProperties
                  }
                >
                  <DeckCard
                    card={card}
                    hidden={open?.card.id === card.id}
                    onPress={(element) => (i === active ? setOpen({ card, element }) : go(i))}
                    onFlickUp={(element) => setOpen({ card, element })}
                  />
                </li>
              )
            })}
            {trailing && (
              <li className="deck-slide" data-active={active === cards.length || undefined}>
                {trailing}
              </li>
            )}
          </ul>
          <button
            type="button"
            className="deck-arrow"
            style={{ left: '1rem' }}
            aria-label="Previous trip"
            disabled={active <= 0}
            onClick={() => go(active - 1)}
          >
            <ChevronLeft aria-hidden />
          </button>
          <button
            type="button"
            className="deck-arrow"
            style={{ right: '1rem' }}
            aria-label="Next trip"
            disabled={active >= count - 1}
            onClick={() => go(active + 1)}
          >
            <ChevronRight aria-hidden />
          </button>
        </div>
      </div>
      {open && (
        <TripImmersive
          card={open.card}
          origin={open.element}
          returning={open.returning}
          onClosed={() => {
            clearReturn()
            setAwaitingReturn(false)
            setOpen(null)
          }}
        />
      )}
    </div>
  )
}

function DeckCard({
  card,
  hidden,
  onPress,
  onFlickUp,
}: {
  card: TripCard
  hidden: boolean
  onPress: (element: HTMLElement) => void
  onFlickUp: (element: HTMLElement) => void
}) {
  const art = useDeckArt(card)
  const today = todayIst()
  const range = formatDayRange(card.startDay, card.endDay, today)
  const from = React.useRef<{ x: number; y: number } | null>(null)
  const flicked = React.useRef(false)

  return (
    <button
      type="button"
      className="deck-card"
      aria-label={`${card.name}, ${range}, ${stageBadge(card, today)}`}
      style={hidden ? { visibility: 'hidden' } : undefined}
      onPointerDown={(e) => {
        from.current = card.stage === 'completed' ? { x: e.clientX, y: e.clientY } : null
        flicked.current = false
      }}
      onPointerUp={(e) => {
        const start = from.current
        from.current = null
        if (!start) return
        const up = start.y - e.clientY
        if (up > FLICK_UP && up > Math.abs(e.clientX - start.x) * 1.2) {
          flicked.current = true
          onFlickUp(e.currentTarget)
        }
      }}
      onClick={(e) => {
        if (flicked.current) flicked.current = false
        else onPress(e.currentTarget)
      }}
    >
      {art.src ? (
        <img
          className="deck-image"
          src={art.src}
          srcSet={art.srcSet}
          sizes="(min-width: 480px) 20rem, 72vw"
          alt=""
          draggable={false}
        />
      ) : (
        <span className="deck-image" style={art.gradient} />
      )}
    </button>
  )
}

/** The middle trip's name, dates, places and travellers, above the cards. Nothing is written on the pictures. */
function Heading({ card, calmEntry }: { card: TripCard | undefined; calmEntry?: boolean }) {
  const lines = card ? deckLines(card) : ['Pick a place and set the dates']
  return (
    <div className="deck-heading" style={calmEntry ? { animation: 'none' } : undefined} aria-live="polite">
      <strong>{card ? card.name : 'New trip'}</strong>
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  )
}

/** The page behind the deck: the middle card's colours, crossfading. Only it and its neighbours are drawn. */
function Backdrop({ cards, active }: { cards: readonly TripCard[]; active: number }) {
  return (
    <div className="deck-backdrop" aria-hidden>
      {cards.map((card, i) =>
        Math.abs(i - active) <= 1 ? <BackdropLayer key={card.id} card={card} active={i === active} /> : null,
      )}
    </div>
  )
}

function BackdropLayer({ card, active }: { card: TripCard; active: boolean }) {
  const art = useDeckArt(card)
  return (
    <span data-active={active || undefined} style={art.src ? { backgroundImage: `url("${art.src}")` } : art.gradient} />
  )
}
