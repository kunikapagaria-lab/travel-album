import type { LucideIcon } from 'lucide-react'
import { Slot } from 'radix-ui'
import * as React from 'react'
import { IconCircle } from '@/components/icon-circle'
import { cn } from '@/lib/utils'

type ListRowProps = Omit<React.ComponentProps<'div'>, 'title'> & {
  icon?: LucideIcon
  /** Anything else in the icon's place, e.g. an Avatar. */
  leading?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  /** Chevron, chip, switch, menu button and so on. */
  trailing?: React.ReactNode
  /** Render the row as its child (a Link or button) so the whole row is one target. */
  asChild?: boolean
  children?: React.ReactNode
}

/**
 * One row: icon circle, title, meta line, trailing slot. At least 56px tall.
 * Put rows inside a `ListGroup` card; it draws the hairlines between them.
 */
export function ListRow({
  icon,
  leading,
  title,
  meta,
  trailing,
  asChild,
  className,
  children,
  ...props
}: ListRowProps) {
  const body = (
    <>
      {icon && <IconCircle icon={icon} />}
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium break-words">{title}</span>
        {meta && <span className="text-body-sm break-words text-muted-foreground">{meta}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-2 text-muted-foreground">{trailing}</span>}
    </>
  )
  const rowClass = cn(
    'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left sm:px-5',
    asChild && 'press outline-offset-[-2px] hover:bg-muted/60',
    className,
  )
  if (asChild) {
    const child = React.Children.only(children) as React.ReactElement<{ children?: React.ReactNode }>
    return (
      <Slot.Root data-slot="list-row" className={rowClass} {...props}>
        {React.cloneElement(child, undefined, body)}
      </Slot.Root>
    )
  }
  return (
    <div data-slot="list-row" className={rowClass} {...props}>
      {body}
    </div>
  )
}

/** A card holding rows, divided by hairlines. Renders a list for screen readers. */
export function ListGroup({ className, children, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      className={cn(
        'flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card text-card-foreground shadow-card',
        className,
      )}
      {...props}
    >
      {React.Children.map(children, (c) => (c ? <li>{c}</li> : null))}
    </ul>
  )
}
