import { Globe } from 'lucide-react'
import * as React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { PrivacyLevel } from '../../shared/privacy'

const LABEL = 'Shown on the shared itinerary'

type PublicMarkProps = {
  /**
   * The field's privacy level, read by the caller with `levelAt` (spec 0002).
   * Only `public` and `public_if_costs` show the mark. This is a display hint;
   * what is really public is decided by the server's public projection.
   */
  level: PrivacyLevel | undefined
  className?: string
}

/** A small globe for things that appear on the shared itinerary. Tap or hover for the label. */
export function PublicMark({ level, className }: PublicMarkProps) {
  const [open, setOpen] = React.useState(false)
  if (level !== 'public' && level !== 'public_if_costs') return null
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={LABEL}
          // Touch has no hover: a tap opens the tooltip too.
          onClick={() => setOpen(true)}
          className={cn(
            // 16px icon, 44px hit area, no change to the surrounding layout.
            '-m-3.5 inline-grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground',
            className,
          )}
        >
          <Globe className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent>{LABEL}</TooltipContent>
    </Tooltip>
  )
}
