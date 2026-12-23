import { Link } from '@tanstack/react-router'
import { Share2 } from 'lucide-react'
import { ON_COVER_CONTROL } from '@/components/hero'
import { Button } from '@/components/ui/button'

/**
 * The Share itinerary icon in the trip header, beside Import itinerary (owner only, like the Share page itself).
 * `inert` is the copy the Trips carousel draws while a trip opens, so the two headers look the same.
 */
export function ShareHeaderIcon({ tripId, inert = false }: { tripId: string; inert?: boolean }) {
  const icon = <Share2 strokeWidth={1.5} aria-hidden />
  if (inert) {
    return (
      <Button type="button" size="icon" variant="ghost" aria-hidden tabIndex={-1} className={ON_COVER_CONTROL}>
        {icon}
      </Button>
    )
  }
  return (
    <Button asChild size="icon" variant="ghost" className={ON_COVER_CONTROL}>
      <Link to="/trips/$tripId/share" params={{ tripId }} aria-label="Share itinerary" title="Share itinerary">
        {icon}
      </Link>
    </Button>
  )
}
