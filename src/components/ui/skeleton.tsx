import * as React from 'react'
import { cn } from '@/lib/utils'

/** Loading placeholder with a soft shimmer; still under reduced motion (index.css). */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn(
        'animate-shimmer rounded-sm bg-muted bg-size-[200%_100%]',
        'bg-linear-to-r from-muted via-[color-mix(in_oklch,var(--muted),var(--foreground)_7%)] to-muted',
        className,
      )}
      {...props}
    />
  )
}

export { Skeleton }
