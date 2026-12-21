import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { ItemFields, type DayOption } from '@/components/item-fields'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { ApiRequestError } from '@/lib/api'
import { useItemForm } from '@/lib/item-form'
import { useCreateItem, useUpdateItem } from '@/lib/items'
import { changedItemFields, checkItemForm, fieldsFromForm, formFromItem, sheetFieldErrors } from '@/lib/plan'
import { errorText } from '@/lib/trips'
import type { ItemView } from '../../shared/schema/item-api'

/**
 * Editing an item in place: the item's row grows downwards into its fields, with Save and Cancel under them.
 * Only what changed is sent (the values when it opened are kept, so a refresh in the background never wipes what
 * you typed). If a companion deleted the item meanwhile, you can keep your version as a new item.
 */
export function InlineItemEditor({
  item,
  tripId,
  days,
  photos,
  focus = 'title',
  onClose,
}: {
  item: ItemView
  tripId: string
  days: readonly DayOption[]
  /** The Photos row of a saved item (spec 0016, AC-21). */
  photos?: React.ReactNode
  /** Which field gets the cursor when the row opens. */
  focus?: 'title' | 'place' | 'time'
  onClose: () => void
}) {
  const [initial] = React.useState(() => formFromItem(item))
  const form = useItemForm(initial)
  const update = useUpdateItem(tripId)
  const create = useCreateItem(tripId)
  const titleRef = React.useRef<HTMLInputElement>(null)
  const formRef = React.useRef<HTMLFormElement>(null)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [clash, setClash] = React.useState(false)

  React.useEffect(() => {
    const named = (name: string) => formRef.current?.querySelector<HTMLInputElement>(`[name=${name}]`)
    // No time box on an item without a day: it falls back to the title.
    const field =
      (focus === 'place' ? named('placeName') : focus === 'time' ? named('startTime') : null) ?? titleRef.current
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'nearest' })
  }, [focus])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const found = checkItemForm(form.values)
    if (Object.keys(found).length > 0) {
      form.setErrors(found)
      if (found.title) titleRef.current?.focus()
      return
    }
    const patch = changedItemFields(initial, form.values)
    if (Object.keys(patch).length === 0) return onClose()
    setSaving(true)
    setFormError(null)
    try {
      await update.mutateAsync({ itemId: item.id, patch })
      onClose()
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) setClash(true)
      else {
        if (err instanceof ApiRequestError && err.fields) form.setErrors(sheetFieldErrors(err.fields))
        setFormError(errorText(err))
      }
    } finally {
      setSaving(false)
    }
  }

  const saveAsNew = async () => {
    setSaving(true)
    try {
      await create.mutateAsync({ id: uuidv7(), ...fieldsFromForm(form.values) })
      toast('Saved as a new item')
      onClose()
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  if (clash) {
    return (
      <div className="flex flex-col gap-3 pb-4 pl-[3.25rem]">
        <p className="text-body-sm text-muted-foreground">
          Someone deleted this item while you were editing. Your edits are still here: you can keep them as a new item.
        </p>
        {formError && <FormMessage>{formError}</FormMessage>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Discard
          </Button>
          <Button onClick={() => void saveAsNew()} loading={saving}>
            Save as new
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      aria-label={`Edit ${item.title}`}
      className="flex flex-col gap-4 pb-4 pl-[3.25rem] sm:pl-[3.75rem]"
    >
      <ItemFields form={form} days={days} titleRef={titleRef} />
      {photos}
      {formError && <FormMessage>{formError}</FormMessage>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save
        </Button>
      </div>
    </form>
  )
}
