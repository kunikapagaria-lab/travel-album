import { Check, MapPin, X } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { TimeField } from '@/components/date-field'
import type { DayOption } from '@/components/item-fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { ApiRequestError } from '@/lib/api'
import { useItemForm } from '@/lib/item-form'
import { useCreateItem, useUpdateItem } from '@/lib/items'
import { changedItemFields, checkItemForm, fieldsFromForm, formFromItem, sheetFieldErrors } from '@/lib/plan'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'
import type { ItemView } from '../../shared/schema/item-api'

/** Small, quiet controls: the row grows a little, it does not turn into a form. */
const small = 'h-9 px-3 text-body-sm'

/**
 * Editing an item where it is: the row's time, title and place turn into boxes in the same spots, with a Maps link
 * under the place and a tick and a cross at the right. Only what changed is sent (the values when it opened are
 * kept, so a refresh in the background never wipes what you typed). If a companion deleted the item meanwhile, you
 * can keep your version as a new item.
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
  /** Which box gets the cursor when the row opens. */
  focus?: 'title' | 'place' | 'time'
  onClose: () => void
}) {
  const [initial] = React.useState(() => formFromItem(item))
  const form = useItemForm(initial)
  const { values, setValues, errors, set } = form
  const update = useUpdateItem(tripId)
  const create = useCreateItem(tripId)
  const titleRef = React.useRef<HTMLInputElement>(null)
  const placeRef = React.useRef<HTMLInputElement>(null)
  const startRef = React.useRef<HTMLInputElement>(null)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [clash, setClash] = React.useState(false)
  const daysAfter = days.filter((d) => values.startDay && d.day > values.startDay)

  React.useEffect(() => {
    const field = (focus === 'place' ? placeRef : focus === 'time' ? startRef : titleRef).current ?? titleRef.current
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'nearest' })
  }, [focus])

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const found = checkItemForm(values)
    if (Object.keys(found).length > 0) {
      form.setErrors(found)
      if (found.title) titleRef.current?.focus()
      return
    }
    const patch = changedItemFields(initial, values)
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
      await create.mutateAsync({ id: uuidv7(), ...fieldsFromForm(values) })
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
      <div className="flex flex-col gap-3 py-3">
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

  const timeError = errors.startTime ?? errors.endTime
  const placeError = errors['place.name'] ?? errors['place.mapsUrl']

  return (
    <form
      noValidate
      aria-label={`Edit ${item.title}`}
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      className="flex flex-col gap-1 py-2"
    >
      <div className="flex items-start gap-3">
        {/* Where the time was: from and to, one over the other. Items without a day have no time. */}
        <div className="flex w-[6.25rem] shrink-0 flex-col items-end gap-1.5 sm:w-28">
          {values.startDay ? (
            <>
              <TimeField
                ref={startRef}
                name="startTime"
                aria-label="Start time, India time"
                value={values.startTime}
                aria-invalid={errors.startTime ? true : undefined}
                className={cn(small, 'px-2 text-[0.75rem]')}
                onValueChange={(v) => setValues((old) => ({ ...old, startTime: v, endTime: v ? old.endTime : '' }))}
              />
              <TimeField
                name="endTime"
                aria-label="End time, India time"
                value={values.endTime}
                disabled={!values.startTime}
                aria-invalid={errors.endTime ? true : undefined}
                className={cn(small, 'px-2 text-[0.75rem]')}
                onValueChange={(v) => set('endTime', v)}
              />
              {values.startTime && (
                <button
                  type="button"
                  onClick={() => setValues((old) => ({ ...old, startTime: '', endTime: '' }))}
                  className="rounded-sm px-1 text-[0.7rem] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Clear time
                </button>
              )}
            </>
          ) : (
            <span className="pt-2 text-right text-[0.75rem] leading-4 text-muted-foreground">Any time</span>
          )}
        </div>

        <span aria-hidden className="w-px self-stretch bg-border" />

        {/* Where the title and the place were. */}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            ref={titleRef}
            name="title"
            aria-label="Title"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder="Title"
            value={values.title}
            aria-invalid={errors.title ? true : undefined}
            className={cn(small, 'font-medium')}
            onChange={(e) => set('title', e.target.value)}
          />
          <div className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <Input
              ref={placeRef}
              name="placeName"
              aria-label="Place"
              autoComplete="off"
              maxLength={CAPS.name}
              placeholder="Place"
              value={values.placeName}
              aria-invalid={errors['place.name'] ? true : undefined}
              className={small}
              onChange={(e) => set('placeName', e.target.value)}
            />
          </div>
          <Input
            name="mapsUrl"
            type="url"
            inputMode="url"
            aria-label="Google Maps link"
            autoComplete="off"
            placeholder="Google Maps link"
            value={values.mapsUrl}
            aria-invalid={errors['place.mapsUrl'] ? true : undefined}
            className={small}
            onChange={(e) => set('mapsUrl', e.target.value)}
          />
          {values.startDay && daysAfter.length > 0 && !values.multiDay && (
            <button
              type="button"
              onClick={() => setValues((old) => ({ ...old, multiDay: true }))}
              className="w-fit rounded-sm px-1 text-body-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Runs over several days
            </button>
          )}
          {values.multiDay && (
            <div className="flex items-center gap-2">
              <Select value={values.endDay || undefined} onValueChange={(v) => set('endDay', v)}>
                <SelectTrigger aria-label="Ends on" className={small}>
                  <SelectValue placeholder="Ends on" />
                </SelectTrigger>
                <SelectContent>
                  {daysAfter.map((d) => (
                    <SelectItem key={d.day} value={d.day}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="One day only"
                className="size-9 shrink-0"
                onClick={() => setValues((old) => ({ ...old, multiDay: false, endDay: '' }))}
              >
                <X aria-hidden />
              </Button>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-1">
          <Button type="submit" variant="ghost" size="icon" aria-label="Save" loading={saving} className="size-9">
            <Check strokeWidth={1.5} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cancel"
            disabled={saving}
            className="size-9"
            onClick={onClose}
          >
            <X strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
      </div>

      {(errors.title || timeError || placeError || errors.endDay || formError) && (
        <div className="flex flex-col gap-0.5 pl-[7.5rem] sm:pl-[8.5rem]">
          {[errors.title, timeError, placeError, errors.endDay].filter(Boolean).map((m) => (
            <p key={m} className="text-body-sm font-medium text-destructive">
              {m}
            </p>
          ))}
          {formError && <FormMessage>{formError}</FormMessage>}
        </div>
      )}
      {photos && <div className="pl-[7.5rem] sm:pl-[8.5rem]">{photos}</div>}
    </form>
  )
}
