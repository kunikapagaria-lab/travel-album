import * as React from 'react'
import { Cover } from '@/components/cover'
import { Card } from '@/components/ui/card'
import type { CoverImage } from '@/lib/cover-image'
import { cn } from '@/lib/utils'

type CoverCardProps = {
  cover: string | null | undefined
  /** A photo over the gradient (spec 0008). Cards never show a credit. */
  image?: CoverImage | null
  title: React.ReactNode
  /** Dates, places: one short line on the fade under the title. */
  meta?: React.ReactNode
  /** Top right of the cover, e.g. a cream Chip ("Live"). */
  badge?: React.ReactNode
  /** Under the cover, e.g. an AvatarStack. */
  footer?: React.ReactNode
  /** A link element (`<Link to=... />`); the whole card becomes that link. */
  link?: React.ReactElement
  className?: string
}

/** The trip card: a cover with the name in serif on its bottom fade. */
export function CoverCard({ cover, image, title, meta, badge, footer, link, className }: CoverCardProps) {
  const body = (
    <>
      <Cover cover={cover} image={image} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="flex aspect-[4/3] flex-col justify-end rounded-lg p-4 sm:p-5">
        {badge && <div className="absolute top-3 right-3">{badge}</div>}
        <span className="text-display-sm text-balance">{title}</span>
        {meta && <span className="mt-1 text-body-sm font-medium text-on-cover/90">{meta}</span>}
      </Cover>
      {footer && <div className="flex min-h-11 items-center justify-between gap-3 px-2 pt-2">{footer}</div>}
    </>
  )
  const cardClass = cn('gap-0 p-2 sm:p-2', className)
  if (link) {
    return (
      <Card asChild variant="interactive" className={cardClass}>
        {React.cloneElement(link as React.ReactElement<{ children?: React.ReactNode }>, undefined, body)}
      </Card>
    )
  }
  return <Card className={cardClass}>{body}</Card>
}
