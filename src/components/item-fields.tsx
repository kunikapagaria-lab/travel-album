import { X } from 'lucide-react'
import * as React from 'react'
import { TimeField } from '@/components/date-field'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { useItemForm } from '@/lib/item-form'
import { CAPS } from '../../shared/primitives'

export interface DayOption {
  day: string
  /** "Day 3 · Sat 13 Dec" */
  label: string
}

type ItemFieldsProps = {
  form: ReturnType<typeof useItemForm>
  days: readonly DayOption[]
  titleRef?: React.Ref<HTMLInputElement>
}

/**
 * The fields of an item, kept to what people fill in: title, time, place and a Maps link. An item that runs over
 * several days stays behind a plain text link until it is wanted. There is no note field: item notes were never shown anywhere.
 * Used by the add sheet and by the editor that opens inside the item's own row.
 */
export function ItemFields({ form, days, titleRef }: ItemFieldsProps) {
  const { values, setValues, errors, set } = form
  const daysAfter = days.filter((d) => values.startDay && d.day > values.startDay)

  return (
    <div className="flex flex-col gap-4">
      <Field label="Title" error={errors.title}>
        <Input
          ref={titleRef}
          name="title"
          autoComplete="off"
          maxLength={CAPS.name}
          placeholder="e.g. Sunset at Chapora Fort"
          value={values.title}
          onChange={(e) => set('title', e.target.value)}
        />
      </Field>

      {values.startDay && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-end gap-1">
            <Field label="From" error={errors.startTime} className="flex-1">
              <TimeField
                name="startTime"
                value={values.startTime}
                onValueChange={(v) => setValues((old) => ({ ...old, startTime: v, endTime: v ? old.endTime : '' }))}
              />
            </Field>
            {values.startTime && !errors.startTime && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Clear the start time"
                className="mb-0.5 size-9"
                onClick={() => setValues((old) => ({ ...old, startTime: '', endTime: '' }))}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
          <div className="flex items-end gap-1">
            <Field label="To" error={errors.endTime} className="flex-1">
              <TimeField
                name="endTime"
                value={values.endTime}
                disabled={!values.startTime}
                onValueChange={(v) => set('endTime', v)}
              />
            </Field>
            {values.endTime && !errors.endTime && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Clear the end time"
                className="mb-0.5 size-9"
                onClick={() => set('endTime', '')}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
          <p className="col-span-2 -mt-2 px-1 text-body-sm text-muted-foreground">India time</p>
        </div>
      )}

      {values.startDay && daysAfter.length > 0 && !values.multiDay && (
        <TextLink onClick={() => setValues((old) => ({ ...old, multiDay: true }))}>Runs over several days</TextLink>
      )}
      {values.multiDay && (
        <div className="flex items-end gap-2">
          <Field label="Ends on" error={errors.endDay} className="flex-1">
            <Select value={values.endDay || undefined} onValueChange={(v) => set('endDay', v)}>
              <SelectTrigger>
                <SelectValue placeholder="Pick the last day" />
              </SelectTrigger>
              <SelectContent>
                {daysAfter.map((d) => (
                  <SelectItem key={d.day} value={d.day}>
                    {d.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="One day only"
            className="mb-0.5 size-9"
            onClick={() => setValues((old) => ({ ...old, multiDay: false, endDay: '' }))}
          >
            <X aria-hidden />
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Place" error={errors['place.name']}>
          <Input
            name="placeName"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder="e.g. Chapora Fort"
            value={values.placeName}
            onChange={(e) => set('placeName', e.target.value)}
          />
        </Field>
        <Field label="Google Maps link" error={errors['place.mapsUrl']}>
          <Input
            name="mapsUrl"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://maps.app.goo.gl/..."
            value={values.mapsUrl}
            onChange={(e) => set('mapsUrl', e.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}

/** A quiet text button for something optional. */
function TextLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-fit rounded-sm px-1 text-body-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
    </button>
  )
}
