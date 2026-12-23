import { Check } from 'lucide-react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { moveTargets } from '@/lib/plan'
import { cn } from '@/lib/utils'
import type { ItemView } from '../../shared/schema/item-api'

/**
 * Pick the day an item moves to (the "Move to another day" action in the plan's edit mode). Every day of the trip is
 * listed, with Not scheduled last. The day it is on is marked, and a several day item cannot go where it would end
 * after the trip does.
 */
export function MoveDaySheet({
  item,
  tripStart,
  tripEnd,
  onPick,
  onClose,
}: {
  /** The item being moved; null keeps the sheet closed. */
  item: ItemView | null
  tripStart: string
  tripEnd: string
  onPick: (item: ItemView, day: string | null) => void
  onClose: () => void
}) {
  const targets = item ? moveTargets(item, tripStart, tripEnd) : []
  return (
    <ResponsiveSheet
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Move to another day"
      description={item ? `Pick where '${item.title}' goes. Its time stays the same.` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <ul className="flex flex-col gap-1">
        {targets.map((t) => (
          <li key={t.day ?? 'none'}>
            <button
              type="button"
              disabled={t.current || !t.fits}
              onClick={() => item && onPick(item, t.day)}
              className={cn(
                'press flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-body hover:bg-muted/60',
                'disabled:pointer-events-none disabled:opacity-50',
              )}
            >
              <span className="flex-1">{t.label}</span>
              {t.current && (
                <span className="flex items-center gap-1 text-body-sm text-muted-foreground">
                  <Check className="size-4" aria-hidden /> Here now
                </span>
              )}
              {!t.current && !t.fits && (
                <span className="text-body-sm text-muted-foreground">Runs past the end of the trip</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </ResponsiveSheet>
  )
}
