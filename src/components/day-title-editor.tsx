import * as React from 'react'
import { toast } from '@/components/ui/sonner'
import { Input, lineFieldClass } from '@/components/ui/input'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'

/**
 * The day's title, edited in place (edit mode of the plan): it saves when you press Enter or leave the box, and
 * Escape puts the old title back. Nothing opens; an unchanged title saves nothing.
 */
export function DayTitleEditor({
  title,
  label,
  disabled,
  onSave,
}: {
  title: string
  /** "Day 3", for the accessible name. */
  label: string
  disabled?: boolean
  onSave: (title: string) => Promise<void>
}) {
  const [value, setValue] = React.useState(title)
  const [saving, setSaving] = React.useState(false)
  // A change that arrives from elsewhere shows, unless you are typing.
  const typing = React.useRef(false)
  React.useEffect(() => {
    if (!typing.current) setValue(title)
  }, [title])

  const commit = async () => {
    typing.current = false
    const next = value.trim()
    if (next === title.trim()) return setValue(title)
    setSaving(true)
    try {
      await onSave(next)
    } catch (e) {
      setValue(title)
      toast(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Input
      aria-label={`Title for ${label}`}
      name="dayTitle"
      autoComplete="off"
      maxLength={CAPS.name}
      placeholder="Add a day title, e.g. Old Goa and the beaches"
      value={value}
      disabled={disabled || saving}
      className={cn(lineFieldClass, 'mt-1')}
      onFocus={() => (typing.current = true)}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          setValue(title)
          typing.current = false
          e.currentTarget.blur()
        }
      }}
    />
  )
}
