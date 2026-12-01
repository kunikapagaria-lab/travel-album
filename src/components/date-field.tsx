import * as React from 'react'
import { fieldControlClass } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type NativeProps = Omit<React.ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  /** `YYYY-MM-DD` for dates, `HH:mm` for times, or '' when empty. */
  value: string
  onValueChange: (value: string) => void
}

const nativeClass = cn(
  fieldControlClass,
  'appearance-none [color-scheme:inherit]',
  '[&::-webkit-date-and-time-value]:text-left [&::-webkit-calendar-picker-indicator]:opacity-70',
)

/**
 * A pill around the native date picker. Native pickers are the best on phones
 * and work offline. The value is a `YYYY-MM-DD` day string (spec 0002).
 */
export function DateField({ value, onValueChange, className, ...props }: NativeProps) {
  return (
    <input
      type="date"
      data-slot="date-field"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      className={cn(nativeClass, className)}
      {...props}
    />
  )
}

/** A pill around the native time picker. The value is `HH:mm`. */
export function TimeField({ value, onValueChange, className, ...props }: NativeProps) {
  return (
    <input
      type="time"
      data-slot="time-field"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      className={cn(nativeClass, className)}
      {...props}
    />
  )
}
