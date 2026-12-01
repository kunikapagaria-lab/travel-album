import { Plus, Trash2, TriangleAlert, X } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { TimeField } from '@/components/date-field'
import { IconCircle } from '@/components/icon-circle'
import { PublicMark } from '@/components/public-mark'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ApiRequestError } from '@/lib/api'
import { CATEGORY_ICON_KEYS, CATEGORY_ICONS, categoryIcon, type CategoryIconKey } from '@/lib/icons'
import { checkItemForm, sheetFieldErrors, type ItemFormValues } from '@/lib/plan'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'
import type { Category } from '../../shared/schema/trip'

const NONE = '__none'
const NEW = '__new'

export interface DayOption {
  day: string
  /** "Day 3 · Sat 13 Dec" */
  label: string
}

type ItemSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  /** The values when the sheet opened. Edits send only what changed from these. */
  initial: ItemFormValues
  days: readonly DayOption[]
  categories: readonly Category[]
  currency: string
  online: boolean
  /** Saves the item. Throws the API error on failure. */
  onSave: (values: ItemFormValues) => Promise<void>
  /** After "Someone deleted this item": create a new item from these values (AC-14). */
  onSaveAsNew: (values: ItemFormValues) => Promise<void>
  onDelete?: () => void
  /** Adds a category for the whole trip and returns it (AC-9). */
  onAddCategory: (name: string, icon: CategoryIconKey) => Promise<Category>
}

/**
 * Add or edit one itinerary item (spec 0006, AC-3, AC-4, AC-9, AC-12, AC-14).
 * Only the title is required. Fields marked with the globe appear on the
 * shared itinerary later.
 */
export function ItemSheet(props: ItemSheetProps) {
  const { open, onOpenChange, mode, initial, days, categories, currency, online } = props
  const formId = React.useId()
  const titleRef = React.useRef<HTMLInputElement>(null)
  const [values, setValues] = React.useState(initial)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [clash, setClash] = React.useState(false)
  const [addingCategory, setAddingCategory] = React.useState(false)

  // Start fresh every time the sheet opens.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setValues(initial)
      setErrors({})
      setFormError(null)
      setSaving(false)
      setClash(false)
      setAddingCategory(false)
    }
  }

  const set = <K extends keyof ItemFormValues>(k: K, v: ItemFormValues[K]) => {
    setValues((old) => ({ ...old, [k]: v }))
    setErrors((old) => {
      if (!old[k] && !(k.startsWith('place') || k === 'mapsUrl')) return old
      const next = { ...old }
      delete next[k]
      if (k === 'placeName') delete next['place.name']
      if (k === 'placeAddress') delete next['place.address']
      if (k === 'mapsUrl') delete next['place.mapsUrl']
      if (k === 'cost') delete next.estimatedCost
      return next
    })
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

  const daysAfter = days.filter((d) => values.startDay && d.day > values.startDay)
  const costLabel = `Rough cost (${currency})`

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
      description={mode === 'create' ? 'Only the title is needed. Everyone in the trip can change it later.' : 'Changes show for everyone in the trip.'}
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
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
        <Field label={<LabelWithMark text="Title" />} error={errors.title}>
          <Input
            ref={titleRef}
            name="title"
            autoComplete="off"
            maxLength={CAPS.name}
            placeholder="Sunset at Chapora Fort"
            value={values.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>

        {addingCategory ? (
          <NewCategory
            online={online}
            onCancel={() => setAddingCategory(false)}
            onAdd={async (name, icon) => {
              const cat = await props.onAddCategory(name, icon)
              set('categoryId', cat.id)
              setAddingCategory(false)
            }}
          />
        ) : (
          <Field label="Category" error={errors.categoryId}>
            <Select
              value={values.categoryId || NONE}
              onValueChange={(v) => (v === NEW ? setAddingCategory(true) : set('categoryId', v === NONE ? '' : v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No category</SelectItem>
                {categories.map((c) => {
                  const Icon = categoryIcon(c.icon)
                  return (
                    <SelectItem key={c.id} value={c.id}>
                      <Icon className="size-5" strokeWidth={1.5} aria-hidden />
                      {c.name}
                    </SelectItem>
                  )
                })}
                <SelectSeparator />
                <SelectItem value={NEW}>
                  <Plus className="size-5" aria-hidden />
                  New category
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}

        <Field label="Day" error={errors.startDay}>
          <Select
            value={values.startDay || NONE}
            onValueChange={(v) => {
              const day = v === NONE ? '' : v
              setValues((old) => ({
                ...old,
                startDay: day,
                // Keep the last day after the first one.
                endDay: old.endDay && day && old.endDay > day ? old.endDay : '',
                multiDay: day ? old.multiDay : false,
                startTime: day ? old.startTime : '',
                endTime: day ? old.endTime : '',
              }))
              setErrors((old) => ({ ...old, startDay: '', endDay: '', startTime: '', endTime: '' }))
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {days.map((d) => (
                <SelectItem key={d.day} value={d.day}>
                  {d.label}
                </SelectItem>
              ))}
              <SelectSeparator />
              <SelectItem value={NONE}>Not scheduled</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        {values.startDay && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-end gap-2">
                <Field label="Start time (India time, optional)" error={errors.startTime} className="flex-1">
                  <TimeField
                    name="startTime"
                    value={values.startTime}
                    onValueChange={(v) => setValues((old) => ({ ...old, startTime: v, endTime: v ? old.endTime : '' }))}
                  />
                </Field>
                {values.startTime && !errors.startTime && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Clear the start time"
                    className="mb-0.5"
                    onClick={() => setValues((old) => ({ ...old, startTime: '', endTime: '' }))}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              {/* Spec 0010, AC-17: optional, on the last day, only with a start time. */}
              <div className="flex items-end gap-2">
                <Field
                  label={!values.startTime ? 'End time (add a start time first)' : values.multiDay ? 'End time on the last day (optional)' : 'End time (optional)'}
                  error={errors.endTime}
                  className="flex-1"
                >
                  <TimeField
                    name="endTime"
                    value={values.endTime}
                    disabled={!values.startTime}
                    onValueChange={(v) => set('endTime', v)}
                  />
                </Field>
                {values.endTime && !errors.endTime && (
                  <Button variant="ghost" size="icon" aria-label="Clear the end time" className="mb-0.5" onClick={() => set('endTime', '')}>
                    <X aria-hidden />
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <label className="flex min-h-11 items-center justify-between gap-4">
                <span className="flex flex-col">
                  <span className="text-body font-medium">Runs over several days</span>
                  <span className="text-body-sm text-muted-foreground">A trek, a road trip leg, a stay</span>
                </span>
                <Switch
                  checked={values.multiDay}
                  disabled={daysAfter.length === 0}
                  onCheckedChange={(on) => setValues((old) => ({ ...old, multiDay: on, endDay: on ? old.endDay : '' }))}
                />
              </label>
              {values.multiDay && (
                <Field label="Last day" error={errors.endDay}>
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
              )}
            </div>
          </>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">Place</legend>
          <Field label={<LabelWithMark text="Place name" />} error={errors['place.name']}>
            <Input
              name="placeName"
              autoComplete="off"
              maxLength={CAPS.name}
              placeholder="Chapora Fort"
              value={values.placeName}
              onChange={(e) => set('placeName', e.target.value)}
            />
          </Field>
          <Field label="Address" hint="Optional. Helps Maps find the right spot." error={errors['place.address']}>
            <Input
              name="placeAddress"
              autoComplete="off"
              maxLength={CAPS.address}
              value={values.placeAddress}
              onChange={(e) => set('placeAddress', e.target.value)}
            />
          </Field>
          <Field label="Google Maps link" hint="Optional. Paste a shared link for the exact pin." error={errors['place.mapsUrl']}>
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
        </fieldset>

        <Field label="Notes" hint="Only your group sees these." error={errors.notes}>
          <Textarea name="notes" maxLength={CAPS.notes} value={values.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>

        <Field
          label="Travel time (minutes)"
          hint="Optional. How long it takes to get there. Adds a Leave by reminder. Only your group sees it."
          error={errors.travelMinutes}
        >
          <Input
            name="travelMinutes"
            inputMode="numeric"
            autoComplete="off"
            placeholder="45"
            value={values.travelMinutes}
            onChange={(e) => set('travelMinutes', e.target.value)}
          />
        </Field>

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">For the shared itinerary</legend>
          <Field label={<LabelWithMark text="Tip" />} hint="Optional. Advice for anyone following your trip." error={errors.publicTip}>
            <Textarea
              name="publicTip"
              maxLength={CAPS.notes}
              className="min-h-20"
              value={values.publicTip}
              onChange={(e) => set('publicTip', e.target.value)}
            />
          </Field>
          <Field
            label={<LabelWithMark text={costLabel} level="public_if_costs" />}
            hint="Optional. Shown only if you choose to share costs."
            error={errors.estimatedCost}
          >
            <Input
              name="cost"
              inputMode="decimal"
              autoComplete="off"
              placeholder="1500"
              value={values.cost}
              onChange={(e) => set('cost', e.target.value)}
            />
          </Field>
        </fieldset>

        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

function LabelWithMark({ text, level = 'public' }: { text: string; level?: 'public' | 'public_if_costs' }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {text}
      <PublicMark level={level} />
    </span>
  )
}

/** Inline form for a new trip category: a name and an icon (AC-9). */
function NewCategory({
  onCancel,
  onAdd,
}: {
  online: boolean
  onCancel: () => void
  onAdd: (name: string, icon: CategoryIconKey) => Promise<void>
}) {
  const [name, setName] = React.useState('')
  const [icon, setIcon] = React.useState<CategoryIconKey>('other')
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const radioName = React.useId()
  const nameRef = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => nameRef.current?.focus(), [])

  const add = async () => {
    if (!name.trim()) {
      setError('Give the category a name')
      nameRef.current?.focus()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onAdd(name.trim(), icon)
    } catch (e) {
      setError(e instanceof ApiRequestError && e.fields?.name ? e.fields.name : errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-input p-4">
      <p className="text-heading">New category</p>
      <Field label="Name" error={error ?? undefined}>
        <Input
          ref={nameRef}
          autoComplete="off"
          maxLength={CAPS.categoryName}
          placeholder="Nightlife"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            // Enter adds the category instead of submitting the item form.
            if (e.key === 'Enter') {
              e.preventDefault()
              void add()
            }
          }}
        />
      </Field>
      <fieldset>
        <legend className="pb-2 text-body font-medium">Icon</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1">
          {CATEGORY_ICON_KEYS.map((key) => {
            const Icon = CATEGORY_ICONS[key]
            return (
              <label key={key} className="press grid cursor-pointer place-items-center py-1">
                <input
                  type="radio"
                  name={radioName}
                  value={key}
                  aria-label={key}
                  checked={icon === key}
                  onChange={() => setIcon(key)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    'grid size-11 place-items-center rounded-full bg-muted text-foreground transition-colors duration-(--duration-fast)',
                    'peer-checked:bg-primary peer-checked:text-primary-foreground',
                    'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                  )}
                >
                  <Icon className="size-5" strokeWidth={1.5} />
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={() => void add()} loading={saving}>
          Add category
        </Button>
      </div>
    </div>
  )
}
