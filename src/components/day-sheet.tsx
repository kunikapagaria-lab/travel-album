import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { PublicMark } from '@/components/public-mark'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ApiRequestError } from '@/lib/api'
import { errorText } from '@/lib/trips'
import { CAPS } from '../../shared/primitives'

type DaySheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** "Day 3 · Sat 13 Dec" */
  dayLabel: string
  initial: { title: string; note: string }
  online: boolean
  /** Saves both; empty strings clear them. Throws the API error on failure. */
  onSave: (details: { title: string; note: string }) => Promise<void>
}

/** A day's title and note (spec 0006, AC-8). The title appears on the shared itinerary; the note stays in the group. */
export function DaySheet({ open, onOpenChange, dayLabel, initial, onSave }: DaySheetProps) {
  const formId = React.useId()
  const [title, setTitle] = React.useState(initial.title)
  const [note, setNote] = React.useState(initial.note)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setTitle(initial.title)
      setNote(initial.note)
      setErrors({})
      setFormError(null)
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (title.trim() === initial.title.trim() && note === initial.note) {
      onOpenChange(false)
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      await onSave({ title: title.trim(), note })
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiRequestError && err.fields) setErrors(err.fields)
      setFormError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={dayLabel}
      description="Name the day and keep notes for the group. Leave both empty to clear them."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
        <Field
          label={
            <span className="inline-flex items-center gap-1.5">
              Day title
              <PublicMark level="public" />
            </span>
          }
          error={errors.title}
        >
          <Input
            name="title"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder="e.g. Old Goa and the beaches"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Note" hint="Only your group sees this." error={errors.note}>
          <Textarea name="note" maxLength={CAPS.notes} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
