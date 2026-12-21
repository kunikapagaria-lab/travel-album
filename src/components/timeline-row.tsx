import { Check, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { PublicMark } from '@/components/public-mark'
import { categoryIcon, hasCategoryIcon } from '@/lib/icons'
import { cn } from '@/lib/utils'
import type { PrivacyLevel } from '../../shared/privacy'
import { formatTimeIst } from '../../shared/time'

type TimelineRowProps = {
  /** Exact start moment (UTC ISO). Null shows `timeLabel`, else "Any time". */
  startAt: string | null
  /** Exact end moment, shown as "to 12:30" under the start (spec 0010, AC-17). */
  endAt?: string | null
  /** Shown in place of a time when there is no `startAt`, e.g. "Day 2 of 3" (spec 0006). */
  timeLabel?: React.ReactNode
  /** The category's icon key (`categories[].icon`). Unknown keys show the fallback icon. */
  icon: string
  /** An icon to show instead of the category's, e.g. a booking type's (spec 0007). */
  iconComponent?: LucideIcon
  title: React.ReactNode
  /** Place name or address. */
  place?: React.ReactNode
  /** Extra meta, e.g. "added by Asha". */
  meta?: React.ReactNode
  /** Privacy level of the item, for the public mark. */
  publicLevel?: PrivacyLevel
  /** Computed by the caller with `isItemDone` (spec 0002, spec 0010). */
  done?: boolean
  /** Happening now: a soft highlight and a "Now" label (spec 0010, AC-7). */
  now?: boolean
  /** Right side: a menu button, a chip. */
  trailing?: React.ReactNode
  /** Makes the time a button (the plan's edit mode: click the time to change it). */
  onTimeClick?: () => void
  className?: string
}

/** One entry in a day: time, category icon, title, place. Rows inside a Timeline are joined by a line. */
export function TimelineRow({
  startAt,
  endAt,
  timeLabel,
  icon,
  iconComponent,
  title,
  place,
  meta,
  publicLevel,
  done,
  now,
  trailing,
  onTimeClick,
  className,
}: TimelineRowProps) {
  // No placeholder circle: an item with no known category icon shows just its title.
  const Icon = iconComponent ?? (hasCategoryIcon(icon) ? categoryIcon(icon) : null)
  const time = (
    <>
      {startAt ? (
        <>
          <time dateTime={startAt} className={cn('block font-medium', done && 'text-muted-foreground')}>
            {formatTimeIst(startAt)}
          </time>
          {endAt && (
            <time dateTime={endAt} className="block text-muted-foreground">
              {formatTimeIst(endAt)}
            </time>
          )}
        </>
      ) : (
        <span className="block text-muted-foreground">{timeLabel ?? 'Any time'}</span>
      )}
    </>
  )
  return (
    <div className={cn('flex min-h-12 items-center gap-3 py-2', now && '-mx-2 rounded-md bg-muted px-2', className)}>
      <div className="w-10 shrink-0 text-right text-[0.75rem] leading-4 tabular-nums sm:w-12">
        {onTimeClick ? (
          <button
            type="button"
            onClick={onTimeClick}
            aria-label="Change the time"
            className="block w-full rounded-sm text-right hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {time}
          </button>
        ) : (
          time
        )}
      </div>
      {/* A thin rule in place of the old round icon: the icon sits plainly beside the title. */}
      <span aria-hidden className={cn('w-px self-stretch', done ? 'bg-primary' : 'bg-border')} />
      {Icon && (
        <Icon
          aria-hidden
          strokeWidth={1.5}
          className={cn('size-4 shrink-0', done ? 'text-primary' : 'text-muted-foreground')}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'line-clamp-2 min-w-0 text-[0.875rem] leading-5 font-medium break-words [&>button]:line-clamp-2 [&>button]:text-left',
              done && 'text-muted-foreground',
            )}
          >
            {title}
            {done && <span className="sr-only"> (done)</span>}
          </span>
          {done && <Check aria-hidden className="size-3.5 shrink-0 text-primary" strokeWidth={2.5} />}
          <PublicMark level={publicLevel} />
          {now && <span className="text-label text-primary">Now</span>}
        </div>
        {place && (
          <span className="flex min-w-0 text-[0.75rem] leading-4 text-muted-foreground [&_svg]:size-3">{place}</span>
        )}
        {meta && <span className="truncate text-[0.75rem] leading-4 text-muted-foreground">{meta}</span>}
      </div>
      {trailing}
    </div>
  )
}

/** An ordered list of TimelineRows with the joining line. */
export function Timeline({ className, children, ...props }: React.ComponentProps<'ol'>) {
  return (
    <ol className={cn('flex flex-col', className)} {...props}>
      {React.Children.map(children, (c) => (c ? <li className="group/timeline">{c}</li> : null))}
    </ol>
  )
}
