import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import * as React from 'react'
import { cn } from '@/lib/utils'

const cardVariants = cva('flex flex-col rounded-xl bg-card text-card-foreground shadow-card', {
  variants: {
    variant: {
      default: '',
      /** The whole card is one link or button. Pass `asChild` with a Link inside. */
      interactive: 'press hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_3%)]',
    },
    padded: {
      true: 'gap-3 p-4 sm:p-5',
      false: '',
    },
  },
  defaultVariants: { variant: 'default', padded: true },
})

type CardProps = React.ComponentProps<'div'> & VariantProps<typeof cardVariants> & { asChild?: boolean }

/** 24px corners. Dark: lifts by lightness. Light: a very soft shadow. */
function Card({ className, variant, padded, asChild, ...props }: CardProps) {
  const Comp = asChild ? Slot.Root : 'div'
  return <Comp data-slot="card" className={cn(cardVariants({ variant, padded }), className)} {...props} />
}

function CardTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 data-slot="card-title" className={cn('text-heading', className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p data-slot="card-description" className={cn('text-body-sm text-muted-foreground', className)} {...props} />
}

export { Card, CardDescription, CardTitle, cardVariants }
