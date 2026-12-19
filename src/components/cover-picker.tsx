import * as React from 'react'
import { Cover } from '@/components/cover'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { COVER_STYLES, isCoverPreset } from '@/lib/covers'
import { cn } from '@/lib/utils'
import { COVER_PRESETS, type CoverPreset } from '../../shared/schema/trip'

type CoverOptionsProps = {
  value: string | null | undefined
  onValueChange: (cover: CoverPreset) => void
  /** `compact` is a 5 column strip of small swatches (inside a form); names stay for screen readers. */
  size?: 'default' | 'compact'
  /** Visible legend; hidden when not given. */
  legend?: React.ReactNode
}

/** The cover tiles as a radio group: arrow keys move, Space picks. */
export function CoverOptions({ value, onValueChange, size = 'default', legend }: CoverOptionsProps) {
  const name = React.useId()
  const selected = isCoverPreset(value) ? value : null
  const compact = size === 'compact'
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={legend ? 'mb-2 px-1 text-body-sm font-medium text-foreground' : 'sr-only'}>
        {legend ?? 'Cover'}
      </legend>
      <div className={compact ? 'grid grid-cols-5 gap-2' : 'grid grid-cols-2 gap-3 sm:grid-cols-3'}>
        {COVER_PRESETS.map((key) => (
          <label key={key} className="press group relative block cursor-pointer">
            <input
              type="radio"
              name={name}
              value={key}
              checked={selected === key}
              onChange={() => onValueChange(key)}
              className="peer sr-only"
            />
            <Cover
              cover={key}
              fade={!compact}
              className={cn(
                'flex ring-offset-2 ring-offset-popover',
                compact ? 'aspect-square min-h-11 rounded-sm' : 'aspect-[4/3] items-end rounded-lg p-3',
                'peer-checked:ring-3 peer-checked:ring-primary',
                'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring',
              )}
            >
              <span className={compact ? 'sr-only' : 'text-body-sm font-semibold'}>{COVER_STYLES[key].label}</span>
            </Cover>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type CoverPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string | null | undefined
  onValueChange: (cover: CoverPreset) => void
}

/** A grid of cover tiles in a sheet. */
export function CoverPicker({ open, onOpenChange, value, onValueChange }: CoverPickerProps) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Choose a cover"
      description="Covers are soft color washes, so nothing personal is ever shown."
      footer={<Button onClick={() => onOpenChange(false)}>Done</Button>}
    >
      <CoverOptions value={value} onValueChange={onValueChange} />
    </ResponsiveSheet>
  )
}
