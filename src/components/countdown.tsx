import { useNow } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { formatRelative } from '../../shared/time'

type CountdownProps = {
  /** The moment counted to (UTC ISO). */
  target: string
  /** `data-xl` for the Today view hero number. */
  size?: 'data' | 'data-xl'
  className?: string
}

/**
 * "in 2h 15m", "now", "started 20m ago". Updates every 30 seconds; screen
 * readers hear it only when the text actually changes.
 */
export function Countdown({ target, size = 'data', className }: CountdownProps) {
  const now = useNow(30_000)
  return (
    <time
      dateTime={target}
      aria-live="polite"
      aria-atomic
      className={cn(size === 'data' ? 'text-data' : 'text-data-xl', className)}
    >
      {formatRelative(target, now)}
    </time>
  )
}
