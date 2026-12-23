import { ArrowRight, CalendarCheck } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { CoverOptions } from '@/components/cover-picker'
import { DateField } from '@/components/date-field'
import { PlacesInput } from '@/components/places-input'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ApiRequestError } from '@/lib/api'
import { changedFields, withDraft } from '@/lib/trip-form'
import { errorText } from '@/lib/trips'
import { LIMITS } from '../../shared/limits'
import { CAPS } from '../../shared/primitives'
import {
  DATE_MODE_REQUIRED,
  tripFields,
  type DateMode,
  type PatchTripInput,
  type TripFields,
} from '../../shared/schema/trip-api'
import { CURRENCIES, type Currency } from '../../shared/currency'
import { clashMessage, firstClash, type NamedSpan } from '../../shared/trip-overlap'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type FieldName = keyof TripFields | 'currency'

type TripFormSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Kept so callers read clearly; creating a trip moved to /trips/new (spec 0008). */
  mode: 'edit'
  trip: TripFields
  /** The trip's currency; editable here, locked by the server once a cost exists (spec 0006, AC-10). */
  currency: Currency
  onUpdate: (patch: PatchTripInput) => Promise<unknown>
  /** Your other trips, so new dates that would clash are caught before saving (the server checks again). */
  others?: readonly NamedSpan[]
}

/**
 * Edit a trip's name, places, dates and fallback colour (spec 0005, AC-5, AC-6).
 * New trips start on the destination wheel at /trips/new (spec 0008). When a
 * date change would move planned items, the sheet asks shift or keep before saving.
 */
export function TripFormSheet(props: TripFormSheetProps) {
  const { open, onOpenChange, mode } = props
  const formId = React.useId()
  const nameRef = React.useRef<HTMLInputElement>(null)

  const initial = (): TripFields => props.trip
  const [values, setValues] = React.useState<TripFields>(initial)
  const initialCurrency = props.currency
  const [currency, setCurrency] = React.useState<Currency>(initialCurrency)
  const [draft, setDraft] = React.useState('')
  const [errors, setErrors] = React.useState<Partial<Record<FieldName, string>>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [dateAsk, setDateAsk] = React.useState<{ affected: number; patch: PatchTripInput } | null>(null)

  // Start fresh every time the sheet opens.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setValues(initial())
      setCurrency(initialCurrency)
      setDraft('')
      setErrors({})
      setFormError(null)
      setSaving(false)
      setDateAsk(null)
    }
  }

  const set = <K extends keyof TripFields>(k: K, v: TripFields[K]) => {
    setValues((old) => ({ ...old, [k]: v }))
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }))
  }

  const fail = (e: unknown) => {
    if (e instanceof ApiRequestError && e.fields && e.code === 'validation_error') {
      setErrors(e.fields as Partial<Record<FieldName, string>>)
    } else if (e instanceof ApiRequestError && e.fields?.currency) {
      setErrors({ currency: e.fields.currency })
    }
    setFormError(errorText(e))
  }

  const send = async (run: () => Promise<unknown>) => {
    setSaving(true)
    setFormError(null)
    try {
      await run()
      onOpenChange(false)
    } catch (e) {
      if (e instanceof ApiRequestError && e.fields?.dateMode === DATE_MODE_REQUIRED) {
        return // handled by the caller
      }
      fail(e)
    } finally {
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const full = { ...values, destinations: withDraft(values.destinations, draft, LIMITS.destinations) }
    setDraft('')
    setValues(full)
    const parsed = tripFields.safeParse(full)
    if (!parsed.success) {
      const next: Partial<Record<FieldName, string>> = {}
      for (const issue of parsed.error.issues) next[issue.path[0] as FieldName] ??= issue.message
      setErrors(next)
      if (next.name) nameRef.current?.focus()
      return
    }
    const datesChanged = parsed.data.startDay !== props.trip.startDay || parsed.data.endDay !== props.trip.endDay
    const clash = datesChanged
      ? firstClash({ startDay: parsed.data.startDay, endDay: parsed.data.endDay }, props.others ?? [])
      : null
    if (clash) {
      setErrors({ endDay: clashMessage(clash) })
      return
    }
    setErrors({})

    const patch: PatchTripInput = { ...changedFields(props.trip, parsed.data) }
    if (currency !== props.currency) patch.currency = currency
    if (Object.keys(patch).length === 0) {
      onOpenChange(false)
      return
    }
    const onUpdate = props.onUpdate
    await send(async () => {
      try {
        await onUpdate(patch)
      } catch (err) {
        if (err instanceof ApiRequestError && err.fields?.dateMode === DATE_MODE_REQUIRED) {
          setDateAsk({ affected: Number(err.fields.affected ?? 0), patch })
        }
        throw err
      }
    })
  }

  const chooseDateMode = async (dateMode: DateMode) => {
    if (!dateAsk) return
    const onUpdate = props.onUpdate
    const patch = { ...dateAsk.patch, dateMode }
    await send(() => onUpdate(patch))
  }

  const saveLabel = 'Save changes'

  if (dateAsk) {
    const n = dateAsk.affected
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Move planned items too?"
        description={`${n} planned ${n === 1 ? 'item is' : 'items are'} affected by the new dates.`}
        footer={
          <Button variant="secondary" onClick={() => setDateAsk(null)} disabled={saving}>
            Back to the form
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <DateModeOption
            title="Shift everything with the new start"
            detail="Each item moves by the same number of days as the start date."
            onClick={() => void chooseDateMode('shift')}
            disabled={saving}
          />
          <DateModeOption
            title="Keep items on their dates"
            detail="Items outside the new dates become Not scheduled. Nothing is deleted."
            onClick={() => void chooseDateMode('trim')}
            disabled={saving}
          />
          {formError && <FormMessage>{formError}</FormMessage>}
        </div>
      </ResponsiveSheet>
    )
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Trip details"
      description="Changes show for everyone in the trip."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
        <Field label="Trip name" error={errors.name}>
          <Input
            ref={nameRef}
            name="name"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder="e.g. Kerala with friends"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </Field>

        <Field label="Places" hint="Optional. Search and pick each one." error={errors.destinations}>
          <PlacesInput
            value={values.destinations}
            onValueChange={(v) => set('destinations', v)}
            onDraftChange={setDraft}
            max={LIMITS.destinations}
            maxLength={CAPS.name}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Start day" error={errors.startDay}>
            <DateField
              name="startDay"
              value={values.startDay}
              onValueChange={(v) => {
                set('startDay', v)
                if (v && (!values.endDay || values.endDay < v)) set('endDay', v)
              }}
            />
          </Field>
          <Field label="End day" error={errors.endDay}>
            <DateField
              name="endDay"
              min={values.startDay || undefined}
              value={values.endDay}
              onValueChange={(v) => set('endDay', v)}
            />
          </Field>
        </div>

        <CoverOptions
          size="compact"
          legend="Colour when there's no photo"
          value={values.cover}
          onValueChange={(c) => set('cover', c)}
        />

        {mode === 'edit' && (
          <Field
            label="Currency"
            hint="Used for rough costs in the plan. It locks once a cost is entered."
            error={errors.currency}
          >
            <Select
              value={currency}
              onValueChange={(v) => {
                setCurrency(v as Currency)
                if (errors.currency) setErrors((x) => ({ ...x, currency: undefined }))
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

function DateModeOption({
  title,
  detail,
  onClick,
  disabled,
}: {
  title: string
  detail: string
  onClick: () => void
  disabled: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="press flex min-h-16 items-center gap-4 rounded-lg border border-input bg-card px-4 py-3 text-left hover:bg-muted/60 disabled:pointer-events-none disabled:opacity-50"
    >
      <CalendarCheck className="size-6 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold">{title}</span>
        <span className="text-body-sm text-muted-foreground">{detail}</span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}
