import { Plus } from 'lucide-react'
import * as React from 'react'
import { AvatarStack } from '@/components/avatar-stack'
import { Cover } from '@/components/cover'
import { Chip } from '@/components/ui/chip'
import { coverTransitionName, useTripCover } from '@/lib/cover-image'
import { stageBadge } from '@/lib/trip-home'
import { cn } from '@/lib/utils'
import type { TripCard } from '../../shared/schema/trip-api'
import { formatDayRange, todayIst } from '../../shared/time'

type TripPhotoCardProps = {
  card: TripCard
  /** A link element (`<Link to=... />`); the whole card becomes that link. */
  link: React.ReactElement
  /** `tall` for the carousel, `tile` for the grid. */
  shape?: 'tall' | 'tile'
  /** For the image size the browser picks. */
  sizes?: string
  /** Mark this card's cover for the grow transition (only the one being opened needs it). */
  transition?: boolean
  className?: string
}

/**
 * A trip as a big photo card (spec 0008, AC-6, AC-8): the cover photo edge to
 * edge, a stage badge, the name in serif, dates and members on the fade.
 * No credit on cards (AC-12).
 */
export function TripPhotoCard({ card, link, shape = 'tall', sizes, transition = true, className }: TripPhotoCardProps) {
  const image = useTripCover(card.id, card.coverPhoto)
  const today = todayIst()
  const body = (
    <Cover
      cover={card.cover}
      image={image}
      sizes={sizes}
      style={transition ? { viewTransitionName: coverTransitionName(card.id) } : undefined}
      className={cn(
        'flex size-full flex-col justify-end rounded-xl p-5',
        shape === 'tall' ? 'aspect-[3/4]' : 'aspect-[4/5]',
      )}
    >
      <Chip variant="cream" className="absolute top-4 left-4">
        {stageBadge(card, today)}
      </Chip>
      <span className={cn('text-balance', shape === 'tall' ? 'text-display' : 'text-display-sm')}>{card.name}</span>
      <span className="mt-1 text-body-sm font-medium text-on-cover/90">{formatDayRange(card.startDay, card.endDay, today)}</span>
      {card.members.length > 0 && (
        <AvatarStack names={card.members.map((m) => m.name)} total={card.memberCount} surface="cover" className="mt-3" />
      )}
    </Cover>
  )
  return React.cloneElement(
    link as React.ReactElement<{ className?: string; children?: React.ReactNode; 'aria-label'?: string }>,
    {
      className: cn(
        'press block rounded-xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring',
        className,
      ),
    },
    body,
  )
}

/** The "New trip" card at the end of the carousel and at the start of the grid. */
export function NewTripCard({
  onClick,
  shape = 'tall',
  className,
}: {
  onClick: () => void
  shape?: 'tall' | 'tile'
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'press flex size-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-input text-muted-foreground transition-colors hover:border-primary hover:text-foreground',
        shape === 'tall' ? 'aspect-[3/4]' : 'aspect-[4/5]',
        className,
      )}
    >
      <span className="grid size-14 place-items-center rounded-full bg-muted text-foreground">
        <Plus className="size-6" strokeWidth={1.5} aria-hidden />
      </span>
      <span className="text-display-sm text-foreground">New trip</span>
      <span className="text-body-sm">Pick a place and set the dates</span>
    </button>
  )
}
