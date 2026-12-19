import { ChevronLeft } from 'lucide-react'
import * as React from 'react'
import { Cover } from '@/components/cover'
import { PhotoCredit } from '@/components/photo-credit'
import { coverCredit, type CoverImage } from '@/lib/cover-image'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Dark see through back for icon buttons sitting on a cover. */
export const ON_COVER_CONTROL = 'bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50'

type HeroProps = {
  cover: string | null | undefined
  /** A photo over the gradient (spec 0008). A place photo shows its credit bottom right. */
  image?: CoverImage | null
  /** Overrides the credit (e.g. the bundled scenery's own). */
  credit?: React.ComponentProps<typeof PhotoCredit>['credit']
  /** Leaves the photo credit off this header (the trip page keeps it in Trip settings, under Cover). */
  hideCredit?: boolean
  /** For the grow transition from a card (spec 0008, AC-10). */
  viewTransitionName?: string
  /** `full` fills the screen (welcome); `header` is the top 44% (trip header). */
  size?: 'full' | 'header'
  /** A link element to the parent screen, e.g. `<Link to="/" />`. Shown as a back button, top left. */
  back?: React.ReactElement
  /** Controls along the top right: theme toggle, menus. */
  topBar?: React.ReactNode
  /** Small wordmark top left, e.g. "Trip Album". */
  wordmark?: React.ReactNode
  /** The big serif line, the screen's h1. */
  headline: React.ReactNode
  /** Small uppercase line under the headline. */
  line?: React.ReactNode
  /** Buttons under everything (cream variants). */
  action?: React.ReactNode
  /** Extra content under the action, e.g. an AvatarStack. */
  children?: React.ReactNode
  /** An even dark tint over the whole cover, for a moodier, photo like look (welcome). */
  tint?: boolean
  /** The headline's level: h1 when the hero opens the screen (default). */
  as?: 'h1' | 'h2'
  className?: string
}

/** A full bleed cover with a big serif headline, edge to edge on every width. */
export function Hero({
  cover,
  image,
  credit,
  hideCredit = false,
  viewTransitionName,
  size = 'header',
  back,
  topBar,
  wordmark,
  headline,
  line,
  action,
  children,
  as: Heading = 'h1',
  tint = false,
  className,
}: HeroProps) {
  return (
    <Cover
      cover={cover}
      image={image}
      priority
      style={viewTransitionName ? { viewTransitionName } : undefined}
      className={cn(
        'flex w-full flex-col px-page pt-[calc(env(safe-area-inset-top)+0.75rem)]',
        // Full screen: the text block sits about two thirds down, not pinned to the bottom edge.
        size === 'full' ? 'min-h-dvh pb-[calc(env(safe-area-inset-bottom)+14dvh)]' : 'min-h-[28vh] pb-5',
        className,
      )}
    >
      {tint && <div aria-hidden className="absolute inset-0 -z-10 bg-scrim/25" />}
      <div className="-mx-1.5 flex min-h-11 items-center gap-2">
        {back && (
          <Button asChild size="icon" variant="ghost" className={ON_COVER_CONTROL}>
            {React.cloneElement(
              back as React.ReactElement<{ 'aria-label'?: string; children?: React.ReactNode }>,
              { 'aria-label': 'Back' },
              <ChevronLeft strokeWidth={1.5} aria-hidden />,
            )}
          </Button>
        )}
        {wordmark && <div className="px-1.5 font-display text-xl italic">{wordmark}</div>}
        <div className="flex-1" />
        {topBar}
      </div>
      <div className={cn('flex flex-1 flex-col justify-end', size === 'full' ? 'gap-4 pt-16' : 'gap-2 pt-6')}>
        <Heading className="max-w-[14ch] text-display-xl text-balance">{headline}</Heading>
        {line && <p className="max-w-[32ch] text-body-sm uppercase tracking-[0.04em] text-on-cover">{line}</p>}
        {action && <div className="flex flex-wrap gap-3 pt-2">{action}</div>}
        {children}
      </div>
      {!hideCredit && (
        <PhotoCredit
          credit={credit ?? coverCredit(image)}
          className="absolute right-[max(0.75rem,env(safe-area-inset-right))] bottom-3 max-w-[calc(100%-1.5rem)]"
        />
      )}
    </Cover>
  )
}
