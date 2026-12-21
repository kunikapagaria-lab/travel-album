import { Trash2, TriangleAlert } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { IconCircle } from '@/components/icon-circle'
import { ItemFields, type DayOption } from '@/components/item-fields'
import { useItemForm } from '@/lib/item-form'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { ApiRequestError } from '@/lib/api'
import { checkItemForm, sheetFieldErrors, type ItemFormValues } from '@/lib/plan'
import { errorText } from '@/lib/trips'

type ItemSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  /** The values when the sheet opened. Edits send only what changed from these. */
  initial: ItemFormValues
  days: readonly DayOption[]
  /** Saves the item. Throws the API error on failure. */
  onSave: (values: ItemFormValues) => Promise<void>
  /** After "Someone deleted this item": create a new item from these values (AC-14). */
  onSaveAsNew: (values: ItemFormValues) => Promise<void>
  onDelete?: () => void
  /** The Photos row of a saved item (spec 0016, AC-21). */
  photos?: React.ReactNode
}

/**
 * Add or edit one itinerary item (spec 0006, AC-3, AC-4, AC-9, AC-12, AC-14). Address, travel time, tip and cost are
 * no longer asked for here; items that already have them keep them (an edit sends only what changed).
 * Only the title is required; the day is the one you added it from. Fields marked with the globe appear on the
 * shared itinerary later.
 */
export function ItemSheet(props: ItemSheetProps) {
  const { open, onOpenChange, mode, initial, days } = props
  const formId = React.useId()
  const titleRef = React.useRef<HTMLInputElement>(null)
  const form = useItemForm(initial)
  const { values, setErrors } = form
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [clash, setClash] = React.useState(false)

  // Start fresh every time the sheet opens.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      form.reset(initial)
      setFormError(null)
      setSaving(false)
      setClash(false)
    }
  }

  const fail = (e: unknown) => {
    if (e instanceof ApiRequestError && e.fields) setErrors(sheetFieldErrors(e.fields))
    setFormError(errorText(e))
  }

  const run = async (save: () => Promise<void>) => {
    setSaving(true)
    setFormError(null)
    try {
      await save()
      onOpenChange(false)
    } catch (e) {
      if (mode === 'edit' && e instanceof ApiRequestError && e.status === 404) setClash(true)
      else fail(e)
    } finally {
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const found = checkItemForm(values)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      if (found.title) titleRef.current?.focus()
      return
    }
    await run(() => props.onSave(values))
  }

  if (clash) {
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Someone deleted this item"
        description="A companion removed it while you were editing. You can keep your version as a new item."
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
              Discard
            </Button>
            <Button onClick={() => void run(() => props.onSaveAsNew(values))} loading={saving}>
              Save as new
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-4 rounded-lg bg-muted/60 p-4">
          <IconCircle icon={TriangleAlert} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-heading break-words">{values.title || 'Untitled item'}</p>
            <p className="text-body-sm text-muted-foreground">Your edits are still here until you choose.</p>
          </div>
        </div>
        {formError && <FormMessage>{formError}</FormMessage>}
      </ResponsiveSheet>
    )
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'create' ? 'Add to the plan' : 'Edit plan item'}
      footer={
        <>
          {mode === 'edit' && props.onDelete && (
            <Button variant="ghost" className="mr-auto text-destructive" onClick={props.onDelete} disabled={saving}>
              <Trash2 aria-hidden />
              Delete
            </Button>
          )}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {mode === 'create' ? 'Add' : 'Save'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <ItemFields form={form} days={days} titleRef={titleRef} />
        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
      {props.photos}
    </ResponsiveSheet>
  )
}
