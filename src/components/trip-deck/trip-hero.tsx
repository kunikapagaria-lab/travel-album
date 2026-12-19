import * as React from 'react'
import { useDeckArt } from '@/components/trip-deck/deck-art'
import { deckLines, type TripLines } from '@/components/trip-deck/deck-lines'
import type { TripCard } from '../../../shared/schema/trip-api'
import './trip-deck.css'

type HeroTrip = TripLines & Pick<TripCard, 'id' | 'cover' | 'coverPhoto'>

/** The page behind a trip: its cover, very blurred and faint, over a warm near black. */
export function TripBackdrop({
  trip,
  ref,
  fixed,
}: {
  trip: HeroTrip
  ref?: React.Ref<HTMLDivElement>
  fixed?: boolean
}) {
  const art = useDeckArt(trip)
  return (
    <div ref={ref} className={fixed ? 'immersive-bg immersive-bg-page' : 'immersive-bg'} aria-hidden>
      <span style={art.src ? { backgroundImage: `url("${art.src}")` } : art.gradient} />
    </div>
  )
}

/**
 * The top of a trip: the cover melting downwards into the page, with the name
 * and the two small lines over its foot. The card flight lands on exactly this,
 * so opening a card and the trip page look like one screen.
 */
export function TripHero({
  trip,
  heroRef,
  frameRef,
  headingRef,
  viewTransitionName,
  titleAs: Title = 'h1',
}: {
  trip: HeroTrip
  heroRef?: React.Ref<HTMLDivElement>
  frameRef?: React.Ref<HTMLDivElement>
  headingRef?: React.Ref<HTMLDivElement>
  viewTransitionName?: string
  titleAs?: 'h1' | 'h2'
}) {
  const art = useDeckArt(trip)
  const [first, second] = deckLines(trip)
  return (
    <div ref={heroRef} className="immersive-hero">
      <div ref={frameRef} className="immersive-frame" style={viewTransitionName ? { viewTransitionName } : undefined}>
        {art.src ? (
          <img
            className="deck-image"
            src={art.src}
            srcSet={art.srcSet}
            sizes="(min-width: 704px) 44rem, 100vw"
            alt=""
            draggable={false}
          />
        ) : (
          <span className="deck-image" style={art.gradient} />
        )}
        <span className="immersive-shade" />
      </div>
      <div ref={headingRef} className="immersive-heading">
        <Title className="text-display text-balance break-words">{trip.name}</Title>
        <p className="text-sm text-white/85">{first}</p>
        <p className="text-sm text-white/70">{second}</p>
      </div>
    </div>
  )
}
