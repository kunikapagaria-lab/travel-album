import { UNSPLASH_HOME, type CoverPhoto } from '../../shared/schema/photo'
import { cn } from '@/lib/utils'

/**
 * "Photo by <name> on Unsplash" (spec 0008, AC-12). Small, in a bottom corner
 * of full photo views only: never on cards, tiles or chips. Sits on a cover,
 * so it uses the on cover text color over a soft scrim.
 */
export function PhotoCredit({
  credit,
  homeUrl,
  source,
  className,
}: {
  credit: CoverPhoto['credit'] | null | undefined
  homeUrl?: string
  source?: string
  className?: string
}) {
  if (!credit) return null
  const wikimedia = credit.photoUrl.startsWith('https://commons.wikimedia.org/')
  const sourceName = source ?? (wikimedia ? 'Wikimedia Commons' : 'Unsplash')
  const sourceUrl = homeUrl ?? (wikimedia ? 'https://commons.wikimedia.org/' : UNSPLASH_HOME)
  const link = 'underline decoration-on-cover/50 underline-offset-2 hover:decoration-on-cover rounded-sm'
  return (
    <p
      className={cn(
        'pointer-events-auto rounded-full bg-scrim/45 px-3 py-1 text-label font-normal normal-case tracking-normal text-on-cover/90 backdrop-blur-sm',
        className,
      )}
    >
      Photo by{' '}
      <a href={credit.profileUrl} target="_blank" rel="noopener noreferrer" className={link}>
        {credit.name}
      </a>{' '}
      on{' '}
      <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
        {sourceName}
      </a>
    </p>
  )
}
