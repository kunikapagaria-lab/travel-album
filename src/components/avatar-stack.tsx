import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

/** Two letters: first letters of the first two words, else the first two letters. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

type AvatarStackProps = {
  /** Member names. */
  names: readonly string[]
  /** How many circles before "+N" (default 4). */
  max?: number
  /** Everyone in the trip, when `names` holds only the first few (trip cards). Defaults to `names.length`. */
  total?: number
  /** Ring color behind each circle: the surface it sits on. */
  surface?: 'background' | 'card' | 'cover'
  className?: string
}

const RINGS = { background: 'ring-background', card: 'ring-card', cover: 'ring-scrim/50' } as const

/** Overlapping initials circles for trip members, up to 4 plus "+N". */
export function AvatarStack({ names, total = names.length, max = 4, surface = 'card', className }: AvatarStackProps) {
  const shown = names.slice(0, max)
  const extra = total - shown.length
  const ring = RINGS[surface]
  const others = total - names.length
  const label = `${total} ${total === 1 ? 'person' : 'people'}: ${names.join(', ')}${others > 0 ? ` and ${others} more` : ''}`
  return (
    <div role="img" aria-label={label} className={cn('flex -space-x-2', className)}>
      {shown.map((n, i) => (
        <Avatar key={`${n}-${i}`} aria-hidden className={cn('ring-2', ring)}>
          <AvatarFallback>{initials(n)}</AvatarFallback>
        </Avatar>
      ))}
      {extra > 0 && (
        <span
          aria-hidden
          className={cn(
            'grid size-10 place-items-center rounded-full bg-muted text-label text-foreground ring-2',
            ring,
          )}
        >
          +{extra}
        </span>
      )}
    </div>
  )
}
