import * as React from 'react'
import { cn } from '@/lib/utils'

/** Shared look for pill shaped text controls (Input, DateField, TimeField, Select trigger). */
export const fieldControlClass = cn(
  'h-12 w-full min-w-0 rounded-full border border-input bg-card px-5 text-body text-foreground',
  'transition-colors duration-(--duration-fast) placeholder:text-muted-foreground/60',
  'focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50',
  'aria-invalid:border-destructive aria-invalid:focus-visible:outline-destructive',
)

/** The quiet look for editing in place: no box, just a line under the text that darkens when you type. */
export const lineFieldClass = cn(
  'h-9 rounded-none border-0 border-b border-input bg-transparent px-0 text-body-sm shadow-none',
  'focus-visible:border-foreground focus-visible:shadow-[0_1px_0_0_var(--foreground)] focus-visible:outline-none',
)

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(fieldControlClass, className)} {...props} />
}

export { Input }
