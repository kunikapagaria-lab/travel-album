import * as React from 'react'
import { cn } from '@/lib/utils'

/** The one control that is not a pill: 16px corners so long text has room. */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-28 w-full rounded-md border border-input bg-card px-4 py-3 text-body text-foreground',
        'transition-colors duration-(--duration-fast) placeholder:text-muted-foreground/60',
        'focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50',
        'aria-invalid:border-destructive aria-invalid:focus-visible:outline-destructive',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
