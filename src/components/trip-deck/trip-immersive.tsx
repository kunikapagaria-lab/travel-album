import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import * as React from 'react'
import { createPortal } from 'react-dom'
import { TripBackdrop, TripHero } from '@/components/trip-deck/trip-hero'
import { bookingsQuery } from '@/lib/bookings'
import { itemsQuery } from '@/lib/items'
import { tripQuery } from '@/lib/trips'
import type { TripCard } from '../../../shared/schema/trip-api'

const OPEN = { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' }
const CLOSE_MS = 380
const OUT = { duration: 300, easing: 'ease-in', fill: 'forwards' as const }
const DELAYS = [200, 260, 320, 380]

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The two ends of the flight: the card's box seen from the hero, and the full hero. Null when it can't be measured. */
function flight(card: HTMLElement | null, hero: HTMLElement | null): [Keyframe, Keyframe] | null {
  const from = card?.getBoundingClientRect()
  const to = hero?.getBoundingClientRect()
  if (!from?.width || !to?.width) return null
  return [
    {
      left: `${from.left - to.left}px`,
      top: `${from.top - to.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
      borderRadius: getComputedStyle(card!).borderTopLeftRadius,
      '--hero-fade': '100%',
    },
    { left: '0px', top: '0px', width: `${to.width}px`, height: `${to.height}px`, borderRadius: '0px', '--hero-fade': '50%' },
  ]
}

/**
 * Opening a card: its picture flies into the top of the screen and melts into
 * it, then the trip's own page takes over, which looks the same up there with
 * that trip's content and tabs below. Back or Escape during the flight sends
 * the picture home. A native modal dialog.
 */
export function TripImmersive({ card, origin, onClosed }: { card: TripCard; origin: HTMLElement; onClosed: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const dialog = React.useRef<HTMLDialogElement>(null)
  const hero = React.useRef<HTMLDivElement>(null)
  const frame = React.useRef<HTMLDivElement>(null)
  const background = React.useRef<HTMLDivElement>(null)
  const back = React.useRef<HTMLButtonElement>(null)
  const heading = React.useRef<HTMLDivElement>(null)
  const closing = React.useRef(false)
  const blocks = () => Array.from(heading.current?.children ?? []) as HTMLElement[]

  const arrive = React.useCallback(() => {
    if (closing.current) return
    const params = { tripId: card.id }
    void navigate({ to: card.stage === 'completed' ? '/trips/$tripId/album' : '/trips/$tripId/plan', params })
  }, [card.id, card.stage, navigate])

  React.useLayoutEffect(() => {
    const node = dialog.current!
    if (!node.open) node.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Get the trip page's data on its way, so it is ready when the picture lands.
    void queryClient.prefetchQuery(tripQuery(card.id))
    void queryClient.prefetchQuery(itemsQuery(card.id))
    void queryClient.prefetchQuery(bookingsQuery(card.id))
    const running: Animation[] = []
    const ends = flight(origin, hero.current)
    let live = true
    if (!calm() && ends && frame.current?.animate) {
      const out = frame.current.animate(ends, OPEN)
      running.push(out)
      for (const el of [background.current, back.current]) {
        if (el) running.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }))
      }
      blocks().forEach((el, i) => {
        running.push(el.animate([{ opacity: 0, transform: 'translateY(1.5rem)' }, { opacity: 1, transform: 'none' }], { ...OPEN, delay: DELAYS[i] ?? DELAYS.at(-1), fill: 'backwards' }))
      })
      // The words finish last; hand over to the page once they have.
      void Promise.all(running.map((a) => a.finished)).then(
        () => live && arrive(),
        () => undefined,
      )
    } else arrive()
    return () => {
      live = false
      running.forEach((a) => a.cancel())
      document.body.style.overflow = overflow
      if (node.open) node.close()
    }
  }, [origin, card.id, queryClient, arrive])

  /** Flies the picture back to the card, measured now, then closes. */
  const close = async () => {
    if (closing.current) return
    closing.current = true
    const ends = flight(origin, hero.current)
    if (!calm() && ends && frame.current?.animate) {
      const home = frame.current.animate([ends[1], ends[0]], { duration: CLOSE_MS, easing: OPEN.easing, fill: 'forwards' })
      for (const el of [background.current, back.current, ...blocks()]) el?.animate([{ opacity: 0 }], OUT)
      await home.finished.catch(() => undefined)
    }
    dialog.current?.close()
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="immersive dark"
      aria-label={card.name}
      // Dialogs opened inside this one must not close it.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        void close()
      }}
      onClose={(e) => {
        if (e.target === e.currentTarget && !e.currentTarget.open) onClosed()
      }}
    >
      <TripBackdrop ref={background} trip={card} />
      <div className="immersive-scroll">
        <TripHero trip={card} heroRef={hero} frameRef={frame} headingRef={heading} titleAs="h2" />
      </div>
      <button ref={back} type="button" className="immersive-back" aria-label="Back" onClick={() => void close()}>
        <ArrowLeft aria-hidden className="size-5" />
      </button>
    </dialog>,
    document.body,
  )
}
