import { Check, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { IconCircle } from '@/components/icon-circle'
import { PublicMark } from '@/components/public-mark'
import { categoryIcon } from '@/lib/icons'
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
  className?: string
}

/** One entry in a day: time, category icon, title, place. Rows inside a Timeline are joined by a line. */
export function TimelineRow({ startAt, endAt, timeLabel, icon, iconComponent, title, place, meta, publicLevel, done, now, trailing, className }: TimelineRowProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-[4rem_2.5rem_1fr] gap-x-3 py-3 sm:grid-cols-[4.5rem_2.5rem_1fr]',
        now && '-mx-2 rounded-lg bg-muted px-2 sm:-mx-3 sm:px-3',
        className,
      )}
    >
      <div className="flex flex-col items-end pt-2 text-right">
        {startAt ? (
          <>
            <time dateTime={startAt} className={cn('text-data', done && 'text-muted-foreground')}>
              {formatTimeIst(startAt)}
            </time>
            {endAt && (
              <span className="text-body-sm text-muted-foreground">
                to <time dateTime={endAt}>{formatTimeIst(endAt)}</time>
              </span>
            )}
          </>
        ) : (
          <span className="text-body-sm font-medium text-muted-foreground">{timeLabel ?? 'Any time'}</span>
        )}
      </div>
      <div className="relative flex justify-center">
        {/* Connector to the next row (hidden on the last one). */}
        <span
          aria-hidden
          className="absolute top-12 -bottom-5 left-1/2 w-px -translate-x-1/2 bg-border group-last/timeline:hidden"
        />
        <span className="relative">
          <IconCircle icon={iconComponent ?? categoryIcon(icon)} className={cn(done && 'text-muted-foreground')} />
          {done && (
            <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background">
              <Check className="size-3" strokeWidth={3} aria-hidden />
            </span>
          )}
        </span>
      </div>
      <div className="flex min-w-0 items-start gap-2 pt-1.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span className={cn('text-heading', done && 'text-muted-foreground')}>
              {title}
              {done && <span className="sr-only"> (done)</span>}
            </span>
            <PublicMark level={publicLevel} className="ml-1" />
            {now && <span className="text-label text-primary">Now</span>}
          </div>
          {place && <span className="truncate text-body text-muted-foreground">{place}</span>}
          {meta && <span className="text-body-sm text-muted-foreground">{meta}</span>}
        </div>
        {trailing}
      </div>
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
