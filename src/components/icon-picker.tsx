import * as React from 'react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { CATEGORY_ICON_KEYS, CATEGORY_ICONS, type CategoryIconKey } from '@/lib/icons'
import { cn } from '@/lib/utils'

type IconPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string | null | undefined
  /** The chosen key is saved as `categories[].icon` (#7). */
  onValueChange: (icon: CategoryIconKey) => void
}

/** Every category icon as a 48px circle in a sheet. Radio group semantics, the chosen one ringed in teal. */
export function IconPicker({ open, onOpenChange, value, onValueChange }: IconPickerProps) {
  const name = React.useId()
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Choose an icon"
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <fieldset>
        <legend className="sr-only">Icon</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
          {CATEGORY_ICON_KEYS.map((key) => {
            const Icon = CATEGORY_ICONS[key]
            return (
              <label key={key} className="press grid cursor-pointer place-items-center py-1">
                <input
                  type="radio"
                  name={name}
                  value={key}
                  aria-label={key}
                  checked={value === key}
                  onChange={() => onValueChange(key)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    'grid size-12 place-items-center rounded-full bg-muted text-foreground transition-colors duration-(--duration-fast)',
                    'peer-checked:bg-primary peer-checked:text-primary-foreground',
                    'peer-checked:ring-2 peer-checked:ring-primary peer-checked:ring-offset-2 peer-checked:ring-offset-popover',
                    'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring',
                  )}
                >
                  <Icon className="size-6" strokeWidth={1.5} />
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
    </ResponsiveSheet>
  )
}
