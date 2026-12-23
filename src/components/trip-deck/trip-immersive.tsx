import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import * as React from 'react'
import { createPortal } from 'react-dom'
import { AccountMenu } from '@/components/account-menu'
import { ImportIcon } from '@/components/itinerary-import'
import { ShareHeaderIcon } from '@/components/share-header-icon'
import { TripBackdrop, TripHero } from '@/components/trip-deck/trip-hero'
import { preloadTripPhotos } from '@/lib/album'
import { bookingsQuery } from '@/lib/bookings'
import { coverTransitionName } from '@/lib/cover-image'
import { useUserId } from '@/lib/device-db'
import { itemsQuery } from '@/lib/items'
import { tripQuery } from '@/lib/trips'
import type { TripCard } from '../../../shared/schema/trip-api'

const OPEN = { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' }
const CLOSE_MS = 300
const OUT = { duration: 240, easing: 'ease-in', fill: 'forwards' as const }
/** Coming back, the words leave first, then the picture flies home and the page behind it clears. */
const HOME_DELAY = 120
const DELAYS = [140, 190, 240, 290]
/** The longest the picture waits for the page behind it to be ready. */
const READY_WAIT_MS = 1500

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The two ends of the flight: the card's resting box seen from the hero, and the full hero. Null when it can't be measured. */
function flight(card: HTMLElement | null, hero: HTMLElement | null): [Keyframe, Keyframe] | null {
  // Measure the unscaled slide wrapper when present so :active { scale: 0.975 } doesn't shrink the start box.
  const box = (card?.parentElement ?? card)?.getBoundingClientRect()
  const to = hero?.getBoundingClientRect()
  if (!box?.width || !to?.width) return null
  return [
    {
      left: `${box.left - to.left}px`,
      top: `${box.top - to.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      borderRadius: getComputedStyle(card!).borderTopLeftRadius,
    },
    { left: '0px', top: '0px', width: `${to.width}px`, height: `${to.height}px`, borderRadius: '0px' },
  ]
}

/**
 * Opening a card: its picture flies into the top of the screen and melts into
 * it, then the trip's own page takes over, which looks the same up there with
 * that trip's content and tabs below. Back or Escape during the flight sends
 * the picture home. With `returning`, it starts open, as the trip page just
 * left, and plays the opening in reverse. A native modal dialog.
 */
export function TripImmersive({
  card,
  origin,
  returning = false,
  onClosed,
}: {
  card: TripCard
  origin: HTMLElement
  returning?: boolean
  onClosed: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Only the owner has the Share icon in the header, so the copy drawn here has it too (the trip is being loaded by now).
  const owner = useQuery(tripQuery(card.id)).data?.myRole === 'owner'
  const dialog = React.useRef<HTMLDialogElement>(null)
  const hero = React.useRef<HTMLDivElement>(null)
  const frame = React.useRef<HTMLDivElement>(null)
  const background = React.useRef<HTMLDivElement>(null)
  const back = React.useRef<HTMLDivElement>(null)
  const heading = React.useRef<HTMLDivElement>(null)
  const closing = React.useRef(false)
  const cleanupClose = React.useRef(false)
  const router = useRouter()
  const userId = useUserId()
  const ready = React.useRef<Promise<unknown>>(Promise.resolve())
  const blocks = () => Array.from(heading.current?.children ?? []) as HTMLElement[]

  const to = card.stage === 'completed' ? ('/trips/$tripId/album' as const) : ('/trips/$tripId/plan' as const)

  // Swaps in the real page only once its code and data are here, without a top-layer ViewTransition jump.
  const arrive = React.useCallback(async () => {
    await Promise.race([ready.current, new Promise((done) => window.setTimeout(done, READY_WAIT_MS))])
    if (closing.current) return
    void navigate({ to, params: { tripId: card.id } })
  }, [card.id, to, navigate])

  // Fetched while the picture flies: the page's code, the trip, and what it shows first.
  // A layout effect, declared first, so it has started before the flight below asks for it.
  React.useLayoutEffect(() => {
    ready.current = Promise.allSettled([
      router.preloadRoute({ to, params: { tripId: card.id } }),
      queryClient.ensureQueryData(tripQuery(card.id)),
      card.stage === 'completed'
        ? userId
          ? preloadTripPhotos(userId, card.id)
          : Promise.resolve()
        : Promise.all([
            queryClient.ensureQueryData(itemsQuery(card.id)),
            queryClient.ensureQueryData(bookingsQuery(card.id)),
          ]),
    ])
  }, [card.id, card.stage, to, userId, router, queryClient])

  React.useLayoutEffect(() => {
    const node = dialog.current!
    cleanupClose.current = false
    if (!node.open) node.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const running: Animation[] = []
    const ends = flight(origin, hero.current)
    let live = true
    if (returning) {
      closing.current = true
      if (!calm() && ends && frame.current?.animate) {
        const words = blocks()
        words.forEach((el, i) => {
          running.push(
            el.animate(
              [
                { opacity: 1, transform: 'none' },
                { opacity: 0, transform: 'translateY(1.5rem)' },
              ],
              { ...OUT, delay: (words.length - 1 - i) * 50 },
            ),
          )
        })
        if (back.current) running.push(back.current.animate([{ opacity: 0 }], OUT))
        if (background.current)
          running.push(
            background.current.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 420,
              delay: HOME_DELAY + 140,
              easing: 'ease-in',
              fill: 'both',
            }),
          )
        running.push(frame.current.animate([ends[1], ends[0]], { ...OPEN, delay: HOME_DELAY, fill: 'both' }))
        void Promise.all(running.map((a) => a.finished)).then(
          () => {
            if (live) node.close()
          },
          () => undefined,
        )
      } else node.close()
    } else if (!calm() && ends && frame.current?.animate) {
      const out = frame.current.animate(ends, OPEN)
      running.push(out)
      for (const el of [background.current, back.current]) {
        if (el) running.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }))
      }
      blocks().forEach((el, i) => {
        running.push(
          el.animate(
            [
              { opacity: 0, transform: 'translateY(1.5rem)' },
              { opacity: 1, transform: 'none' },
            ],
            { ...OPEN, delay: DELAYS[i] ?? DELAYS.at(-1), fill: 'backwards' },
          ),
        )
      })
      // The words finish last; hand over to the page once they have.
      void Promise.all(running.map((a) => a.finished)).then(
        () => {
          if (live) void arrive()
        },
        () => undefined,
      )
    } else void arrive()
    return () => {
      live = false
      running.forEach((a) => a.cancel())
      document.body.style.overflow = overflow
      if (node.open) {
        cleanupClose.current = true
        node.close()
      }
    }
  }, [origin, arrive, returning])

  /** Flies the picture back to the card, measured now, then closes. */
  const close = async () => {
    if (closing.current) return
    closing.current = true
    const ends = flight(origin, hero.current)
    if (!calm() && ends && frame.current?.animate) {
      const home = frame.current.animate([ends[1], ends[0]], {
        duration: CLOSE_MS,
        easing: OPEN.easing,
        fill: 'forwards',
      })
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
        if (cleanupClose.current) {
          cleanupClose.current = false
          return
        }
        if (e.target === e.currentTarget && !e.currentTarget.open) onClosed()
      }}
    >
      <TripBackdrop ref={background} trip={card} />
      <div className="immersive-scroll">
        <TripHero
          trip={card}
          heroRef={hero}
          frameRef={frame}
          headingRef={heading}
          titleAs="h2"
          viewTransitionName={coverTransitionName(card.id)}
        />
      </div>
      {/* The same buttons as the trip page header, in the same place, so the handoff changes nothing and they all fade together. */}
      <div ref={back} className="immersive-bar">
        <button type="button" className="immersive-back !static" aria-label="Back" onClick={() => void close()}>
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="flex-1" />
        <ImportIcon aria-hidden tabIndex={-1} />
        {owner && <ShareHeaderIcon tripId={card.id} inert />}
        <AccountMenu glass glassTrigger />
      </div>
    </dialog>,
    document.body,
  )
}
