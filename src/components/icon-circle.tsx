import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

type IconCircleProps = {
  icon: LucideIcon
  /** 40px (rows, timeline), 48px (pickers), 56px (empty states). */
  size?: 'md' | 'lg' | 'xl'
  className?: string
}

const SIZES = { md: 'size-10 [&_svg]:size-5', lg: 'size-12 [&_svg]:size-6', xl: 'size-14 [&_svg]:size-6' }

/** A monochrome icon in a muted circle. No color coding. Decorative. */
export function IconCircle({ icon: Icon, size = 'md', className }: IconCircleProps) {
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-full bg-muted text-foreground', SIZES[size], className)}
    >
      <Icon strokeWidth={1.5} />
    </span>
  )
}
