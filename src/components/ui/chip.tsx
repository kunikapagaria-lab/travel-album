import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'
import { cn } from '@/lib/utils'

const chipVariants = cva(
  [
    'inline-flex h-8 w-fit shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-label whitespace-nowrap',
    '[&>svg]:pointer-events-none [&>svg]:size-4 [&>svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        neutral: 'bg-muted text-foreground',
        success: 'bg-success text-success-foreground',
        warning: 'bg-warning text-warning-foreground',
        /** Only on covers. */
        cream: 'bg-cream text-cream-foreground',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
)

type ChipProps = React.ComponentProps<'span'> & VariantProps<typeof chipVariants>

/** A small status or meta pill. Color never carries meaning alone: always give it text. */
function Chip({ className, variant, ...props }: ChipProps) {
  return <span data-slot="chip" className={cn(chipVariants({ variant }), className)} {...props} />
}

type ToggleChipProps = Omit<React.ComponentProps<'button'>, 'onChange'> & {
  selected: boolean
  onSelectedChange: (selected: boolean) => void
}

/**
 * A chip you can switch on and off (filters). Uses aria-pressed.
 * The visible pill is 32px; the hit area is 44px tall.
 */
function ToggleChip({ className, selected, onSelectedChange, children, ...props }: ToggleChipProps) {
  return (
    <button
      type="button"
      data-slot="chip"
      aria-pressed={selected}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        'press group relative inline-flex items-center py-1.5 [&_svg]:size-4',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          chipVariants({ variant: 'neutral' }),
          'border border-input transition-colors duration-(--duration-fast)',
          selected && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {children}
      </span>
    </button>
  )
}

export { Chip, chipVariants, ToggleChip }
