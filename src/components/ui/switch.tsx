import { Switch as SwitchPrimitive } from 'radix-ui'
import * as React from 'react'
import { cn } from '@/lib/utils'

/** A 28 by 48 track inside a 44px tall hit area. */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer group/switch relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-transparent',
        'transition-colors duration-(--duration-fast)',
        // Invisible hit area: 44px tall, a little wider than the track.
        "before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']",
        'data-[state=checked]:bg-primary data-[state=unchecked]:border-input data-[state=unchecked]:bg-muted',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-5 rounded-full shadow-sm transition-transform duration-(--duration-fast) ease-out',
          'data-[state=checked]:translate-x-6 data-[state=checked]:bg-primary-foreground',
          'data-[state=unchecked]:translate-x-1 data-[state=unchecked]:bg-foreground',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
