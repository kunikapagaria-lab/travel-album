import { Slot } from 'radix-ui'
import * as React from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type FieldProps = {
  label: React.ReactNode
  /** Helper text under the control. */
  hint?: React.ReactNode
  /** Error message. Marks the control invalid and replaces nothing: the hint stays. */
  error?: React.ReactNode
  /** Visually hide the label (it stays for screen readers). */
  hideLabel?: boolean
  className?: string
  /** One control: Input, Textarea, DateField, a Select trigger and so on. */
  children: React.ReactElement
}

/**
 * Label, hint and error around one control. Wires id, aria-describedby and
 * aria-invalid onto the child, so `<Field label="Name"><Input {...register('name')} /></Field>` just works.
 */
function Field({ label, hint, error, hideLabel, className, children }: FieldProps) {
  const id = React.useId()
  const controlId = `${id}-control`
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div data-slot="field" data-invalid={error ? true : undefined} className={cn('flex w-full flex-col gap-2', className)}>
      <Label htmlFor={controlId} className={cn('px-1', hideLabel && 'sr-only')}>
        {label}
      </Label>
      <Slot.Root id={controlId} aria-describedby={describedBy} aria-invalid={error ? true : undefined}>
        {children}
      </Slot.Root>
      {hint && (
        <p id={hintId} className="px-1 text-body-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="px-1 text-body-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export { Field, type FieldProps }
