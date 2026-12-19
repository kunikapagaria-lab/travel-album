import { Plus } from 'lucide-react'
import { ON_COVER_CONTROL } from '@/components/hero'
import { useNewTrip } from '@/components/new-trip'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** The round + in the top bar: starts a new trip. */
export function NewTripButton({
  onCover = false,
  glass = false,
  className,
}: {
  onCover?: boolean
  glass?: boolean
  className?: string
}) {
  const [start] = useNewTrip()
  return (
    <Button
      type="button"
      size="icon"
      aria-label="New trip"
      className={cn(
        onCover && ON_COVER_CONTROL,
        glass && 'border border-on-cover/25 bg-scrim/70 text-on-cover shadow-float hover:bg-scrim/85',
        className,
      )}
      variant={onCover || glass ? 'ghost' : 'primary'}
      onClick={start}
    >
      <Plus aria-hidden />
    </Button>
  )
}
