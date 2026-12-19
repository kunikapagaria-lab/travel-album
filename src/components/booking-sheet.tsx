import { ArrowLeft, TriangleAlert, X } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { FormFiles } from '@/components/booking-files'
import { DateField, TimeField } from '@/components/date-field'
import { IconCircle } from '@/components/icon-circle'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { TicketPdfButton } from '@/components/ticket-pdf-button'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ApiRequestError } from '@/lib/api'
import type { PickedFile } from '@/lib/booking-files'
import {
  BOOKING_TYPE_CONFIG,
  bookingFieldErrors,
  checkBookingForm,
  routeTitle,
  typeConfig,
  withRouteTitle,
  type BookingFormValues,
} from '@/lib/bookings'
import { bookingIcon } from '@/lib/icons'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'
import { BOOKING_TYPES, type BookingType } from '../../shared/schema/booking'

export interface TravellerOption {
  userId: string
  name: string
}

type BookingSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  /** Edit: the values when the sheet opened; edits send only what changed from these. Create: null until a type is picked. */
  initial: BookingFormValues | null
  /** The empty form for a picked type (create). */
  newForm: (type: BookingType) => BookingFormValues
  members: readonly TravellerOption[]
  currency: string
  online: boolean
  /** The booking the picked files go to, so their upload progress shows here (AC-8). */
  bookingId: string | null
  /** Saves the booking, then uploads the picked files one by one. Throws the API error if the booking fails. */
  onSave: (values: BookingFormValues, files: PickedFile[]) => Promise<void>
  /** After "Someone deleted this booking": create a new booking from these values, without the old files (AC-14). */
  onSaveAsNew: (values: BookingFormValues, files: PickedFile[]) => Promise<void>
  /** A PDF with several tickets: create one booking for each, each with the PDF attached. */
  onAddMany?: (list: BookingFormValues[], file: PickedFile) => Promise<void>
}

/**
 * Add or edit one booking (spec 0007, AC-3, AC-4, AC-5, AC-14). Adding starts
 * with a grid of the seven types; the form then shows the common fields and
 * only that type's own fields, with its labels. The type is fixed once saved.
 */
export function BookingSheet(props: BookingSheetProps) {
  const { open, onOpenChange, mode, initial, newForm, members, currency, online } = props
  const formId = React.useId()
  const titleRef = React.useRef<HTMLInputElement>(null)
  const [values, setValues] = React.useState<BookingFormValues | null>(initial)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [clash, setClash] = React.useState(false)
  const [picked, setPicked] = React.useState<PickedFile[]>([])
  // What reading a PDF ticket filled in, shown above the form.
  const [ticketNote, setTicketNote] = React.useState<string | null>(null)
  // A PDF with several tickets: each to tick, and the PDF itself.
  const [many, setMany] = React.useState<{
    rows: { values: BookingFormValues; on: boolean; error: string | null }[]
    file: PickedFile
  } | null>(null)

  // Start fresh every time the sheet opens.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setValues(initial)
      setPicked([])
      setTicketNote(null)
      setMany(null)
      setErrors({})
      setFormError(null)
      setSaving(false)
      setClash(false)
    }
  }

  const clearError = (...keys: string[]) =>
    setErrors((old) => {
      if (!keys.some((k) => old[k])) return old
      const next = { ...old }
      for (const k of keys) delete next[k]
      return next
    })

  const set = <K extends keyof BookingFormValues>(k: K, v: BookingFormValues[K], ...errorKeys: string[]) => {
    setValues((old) => (old ? { ...old, [k]: v } : old))
    clearError(k, ...errorKeys)
  }

  const setDetail = (k: string, v: string) => {
    setValues((old) => (old ? { ...old, details: { ...old.details, [k]: v } } : old))
    clearError(`details.${k}`)
  }

  const run = async (save: () => Promise<void>) => {
    setSaving(true)
    setFormError(null)
    try {
      await save()
      onOpenChange(false)
    } catch (e) {
      if (mode === 'edit' && e instanceof ApiRequestError && e.status === 404) setClash(true)
      else {
        if (e instanceof ApiRequestError && e.fields) setErrors(bookingFieldErrors(e.fields))
        setFormError(errorText(e))
      }
    } finally {
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!values) return
    const filled = withRouteTitle(values)
    if (filled !== values) setValues(filled)
    const found = checkBookingForm(filled)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      if (found.title) titleRef.current?.focus()
      return
    }
    await run(() => props.onSave(filled, picked))
  }

  if (!values && many) {
    const chosen = many.rows.filter((r) => r.on)
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title={`${many.rows.length} tickets in this PDF`}
        description="Untick any you don't want. Each is added as its own booking with the PDF attached."
        footer={
          <>
            <Button variant="ghost" disabled={saving} onClick={() => setMany(null)}>
              Back
            </Button>
            <Button
              loading={saving}
              disabled={chosen.length === 0}
              onClick={() =>
                void run(() =>
                  props.onAddMany!(
                    chosen.map((r) => withRouteTitle(r.values)),
                    many.file,
                  ),
                )
              }
            >
              Add {chosen.length}
            </Button>
          </>
        }
      >
        <div className="flex flex-col">
          {many.rows.map((r, i) => (
            <label key={i} className="flex items-start gap-3 border-b border-border py-2.5">
              <Checkbox
                checked={r.on}
                disabled={r.error !== null}
                onCheckedChange={(v) =>
                  setMany((m) => m && { ...m, rows: m.rows.map((x, j) => (j === i ? { ...x, on: v === true } : x)) })
                }
                className="mt-0.5"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body-sm">
                  {withRouteTitle(r.values).title || typeConfig(r.values.type).label}
                </span>
                <span className="text-xs text-muted-foreground">
                  {[r.values.startDay, r.values.startTime].filter(Boolean).join(' ')}
                  {r.values.endTime ? ` to ${r.values.endTime}` : ''}
                </span>
                {r.error && <span className="text-xs text-destructive">Can't add: {r.error}</span>}
              </span>
            </label>
          ))}
          {formError && <FormMessage>{formError}</FormMessage>}
        </div>
      </ResponsiveSheet>
    )
  }

  if (!values) {
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Add a booking"
        description="What kind of booking is it?"
      >
        <div className="flex flex-col gap-5">
          <TicketPdfButton
            newForm={newForm}
            year={Number(newForm('other').startDay.slice(0, 4)) || new Date().getFullYear()}
            onFilledMany={
              props.onAddMany
                ? (list, file) =>
                    setMany({
                      file,
                      rows: list.map((v) => {
                        const bad = checkBookingForm(withRouteTitle(v))
                        const error = Object.values(bad)[0] ?? null
                        return { values: v, on: error === null, error }
                      }),
                    })
                : undefined
            }
            onFilled={(filled, file, note) => {
              setValues(filled)
              setPicked([file])
              setTicketNote(note)
            }}
          />
          <p className="text-center text-label text-muted-foreground">or choose a type</p>
          <TypeGrid
            onPick={(type) => {
              setTicketNote(null)
              setValues(newForm(type))
            }}
          />
        </div>
      </ResponsiveSheet>
    )
  }

  const config = typeConfig(values.type)

  if (clash) {
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Someone deleted this booking"
        description="A companion removed it while you were editing. You can keep your version as a new booking, without its files."
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
              Discard
            </Button>
            <Button onClick={() => void run(() => props.onSaveAsNew(withRouteTitle(values), picked))} loading={saving}>
              Save as new
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-4 rounded-lg bg-muted/60 p-4">
          <IconCircle icon={TriangleAlert} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-heading break-words">{values.title || 'Untitled booking'}</p>
            <p className="text-body-sm text-muted-foreground">Your edits are still here until you choose.</p>
          </div>
        </div>
        {!online && <FormMessage tone="note">Adding files needs a connection.</FormMessage>}
        {formError && <FormMessage>{formError}</FormMessage>}
      </ResponsiveSheet>
    )
  }

  const suggestedTitle = routeTitle(values)
  const allTicked = values.travellerIds.length === members.length

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'create' ? `Add a ${config.label.toLowerCase()}` : `Edit ${config.label.toLowerCase()}`}
      description="Only your group sees bookings. Times are India time."
      footer={
        <>
          {mode === 'create' && !initial && (
            <Button variant="ghost" className="mr-auto" onClick={() => setValues(null)} disabled={saving}>
              <ArrowLeft aria-hidden />
              Type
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
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
        {ticketNote && <FormMessage tone="note">{ticketNote}</FormMessage>}
        <Field
          label="Title"
          hint={suggestedTitle ? `Leave empty for "${suggestedTitle}".` : undefined}
          error={errors.title}
        >
          <Input
            ref={titleRef}
            name="title"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder={suggestedTitle ?? `e.g. ${config.titlePlaceholder}`}
            value={values.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Booking reference" hint="PNR, confirmation or ticket number" error={errors.reference}>
            <Input
              name="reference"
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={CAPS.short}
              placeholder="e.g. X7K2PQ"
              value={values.reference}
              onChange={(e) => set('reference', e.target.value)}
            />
          </Field>
          <Field label="Booked with" hint="Optional. The site or agent" error={errors.provider}>
            <Input
              name="provider"
              autoComplete="off"
              maxLength={CAPS.short}
              placeholder="e.g. MakeMyTrip"
              value={values.provider}
              onChange={(e) => set('provider', e.target.value)}
            />
          </Field>
        </div>

        {config.fromLabel && (
          <fieldset className="flex flex-col gap-4">
            <legend className="pb-3 text-label text-muted-foreground">
              {config.fromIsAddress ? 'Where' : 'Route'}
            </legend>
            <div className={cn('grid gap-4', config.toLabel && 'sm:grid-cols-2')}>
              <Field label={config.fromLabel} error={errors['from.name']}>
                <Input
                  name="fromName"
                  autoComplete="off"
                  maxLength={CAPS.name}
                  value={values.fromName}
                  onChange={(e) => set('fromName', e.target.value, 'from.name')}
                />
              </Field>
              {config.toLabel && (
                <Field label={config.toLabel} error={errors['to.name']}>
                  <Input
                    name="toName"
                    autoComplete="off"
                    maxLength={CAPS.name}
                    value={values.toName}
                    onChange={(e) => set('toName', e.target.value, 'to.name')}
                  />
                </Field>
              )}
            </div>
            {config.fromIsAddress && (
              <>
                <Field label="Address" hint="Optional. Helps Maps find the right spot." error={errors['from.address']}>
                  <Input
                    name="fromAddress"
                    autoComplete="off"
                    maxLength={CAPS.address}
                    value={values.fromAddress}
                    onChange={(e) => set('fromAddress', e.target.value, 'from.address', 'from.name')}
                  />
                </Field>
                <Field
                  label="Google Maps link"
                  hint="Optional. Paste a shared link for the exact pin."
                  error={errors['from.mapsUrl']}
                >
                  <Input
                    name="fromMapsUrl"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://maps.app.goo.gl/..."
                    value={values.fromMapsUrl}
                    onChange={(e) => set('fromMapsUrl', e.target.value, 'from.mapsUrl', 'from.name')}
                  />
                </Field>
              </>
            )}
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">{config.startLabel}</legend>
          <div className="grid grid-cols-[1fr_auto] items-start gap-2 sm:grid-cols-2">
            <Field label="Day" error={errors.startDay}>
              <DateField
                name="startDay"
                required
                value={values.startDay}
                onValueChange={(v) => set('startDay', v, 'endDay')}
              />
            </Field>
            <TimeInput
              label="Time (India time)"
              name="startTime"
              value={values.startTime}
              error={errors.startTime}
              onChange={(v) => set('startTime', v, 'endTime')}
            />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">{config.endLabel}</legend>
          <div className="grid grid-cols-[1fr_auto] items-start gap-2 sm:grid-cols-2">
            <Field label="Day" hint="Leave empty for the same day" error={errors.endDay}>
              <DateField
                name="endDay"
                min={values.startDay || undefined}
                value={values.endDay}
                onValueChange={(v) => set('endDay', v, 'endTime')}
              />
            </Field>
            <TimeInput
              label="Time (India time)"
              name="endTime"
              value={values.endTime}
              error={errors.endTime}
              onChange={(v) => set('endTime', v)}
            />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">{config.label} details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={config.seatLabel} error={errors.seat}>
              <Input
                name="seat"
                autoComplete="off"
                maxLength={CAPS.short}
                value={values.seat}
                onChange={(e) => set('seat', e.target.value)}
              />
            </Field>
            {config.details.map((f) => (
              <Field key={f.key} label={f.label} error={errors[`details.${f.key}`]}>
                <Input
                  name={f.key}
                  autoComplete="off"
                  inputMode={f.kind === 'count' ? 'numeric' : undefined}
                  maxLength={CAPS.short}
                  placeholder={f.placeholder ? `e.g. ${f.placeholder}` : undefined}
                  value={values.details[f.key] ?? ''}
                  onChange={(e) => setDetail(f.key, e.target.value)}
                />
              </Field>
            ))}
            <Field label={`Price (${currency})`} hint="Optional" error={errors.price}>
              <Input
                name="price"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 4500"
                value={values.price}
                onChange={(e) => set('price', e.target.value)}
              />
            </Field>
            <Field
              label="Travel time (minutes)"
              hint="Optional. How long it takes to get there. Adds a Leave by reminder."
              error={errors.travelMinutes}
            >
              <Input
                name="travelMinutes"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 45"
                value={values.travelMinutes}
                onChange={(e) => set('travelMinutes', e.target.value)}
              />
            </Field>
          </div>
        </fieldset>

        <fieldset
          className="relative flex flex-col gap-1"
          aria-describedby={errors.travellerIds ? `${formId}-travellers-error` : undefined}
        >
          <legend className="pb-3 text-label text-muted-foreground">Travellers</legend>
          {members.length > 1 && (
            <Button
              variant="ghost"
              className="absolute -top-2.5 right-0 h-9 px-3"
              onClick={() => set('travellerIds', allTicked ? [] : members.map((m) => m.userId), 'travellerIds')}
            >
              {allTicked ? 'Clear all' : 'Everyone'}
            </Button>
          )}
          {members.map((m) => {
            const checked = values.travellerIds.includes(m.userId)
            return (
              <label key={m.userId} className="flex min-h-11 cursor-pointer items-center gap-3 px-1">
                <Checkbox
                  checked={checked}
                  aria-invalid={errors.travellerIds ? true : undefined}
                  onCheckedChange={(on) =>
                    set(
                      'travellerIds',
                      on ? [...values.travellerIds, m.userId] : values.travellerIds.filter((id) => id !== m.userId),
                    )
                  }
                />
                <span className="text-body">{m.name}</span>
              </label>
            )
          })}
          {errors.travellerIds && (
            <p id={`${formId}-travellers-error`} className="px-1 text-body-sm font-medium text-destructive">
              {errors.travellerIds}
            </p>
          )}
        </fieldset>

        <Field label="Notes" hint="Only your group sees these." error={errors.notes}>
          <Textarea
            name="notes"
            maxLength={CAPS.notes}
            value={values.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>

        <FormFiles
          picked={picked}
          onPickedChange={setPicked}
          bookingId={props.bookingId}
          saving={saving}
          online={online}
        />

        {!online && <FormMessage tone="note">Adding files needs a connection.</FormMessage>}
        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

function TimeInput({
  label,
  name,
  value,
  error,
  onChange,
}: {
  label: string
  name: string
  value: string
  error?: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex items-start gap-1">
      <Field label={label} error={error} className="flex-1">
        <TimeField name={name} value={value} onValueChange={onChange} />
      </Field>
      {value && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Clear ${label.toLowerCase()}`}
          className="mt-7.5 shrink-0"
          onClick={() => onChange('')}
        >
          <X aria-hidden />
        </Button>
      )}
    </div>
  )
}

/** The seven booking types as big buttons (AC-3). */
function TypeGrid({ onPick }: { onPick: (type: BookingType) => void }) {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {BOOKING_TYPES.map((type) => {
        const Icon = bookingIcon(type)
        return (
          <li key={type}>
            <button
              type="button"
              onClick={() => onPick(type)}
              className="press flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-xl border border-input bg-card px-3 py-4 text-body font-medium hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Icon className="size-7" strokeWidth={1.5} aria-hidden />
              {BOOKING_TYPE_CONFIG[type].label}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
