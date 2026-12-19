import { BookUser, Trash2, TriangleAlert } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { IconCircle } from '@/components/icon-circle'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ApiRequestError } from '@/lib/api'
import { CONTACT_ROLE_LABELS, ROLE_ORDER, type ContactRole } from '@/lib/contact-rules'
import { hasContactPicker, pickPhoneContact } from '@/lib/contacts'
import { errorText } from '@/lib/trips'
import { normalizePhone } from '../../shared/phone'
import { CAPS } from '../../shared/primitives'
import { PHONE_HINT, PHONE_MESSAGE, type ContactLinkInput } from '../../shared/schema/contact-api'
import { formatDayLabel } from '../../shared/time'

export interface ContactFormValues {
  name: string
  role: ContactRole
  phone: string
  hasWhatsApp: boolean
  notes: string
  link: ContactLinkInput
}

type ContactSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  initial: ContactFormValues
  /** The trip's days, for "Link to". */
  days: readonly string[]
  /** The trip's bookings, for "Link to". */
  bookings: readonly { id: string; title: string }[]
  online: boolean
  onSave: (values: ContactFormValues) => Promise<void>
  /** After "Someone deleted this contact": create a new one from these values (AC-8). */
  onSaveAsNew: (values: ContactFormValues) => Promise<void>
  onDelete?: () => void
}

const linkValue = (link: ContactLinkInput) =>
  !link ? 'none' : link.kind === 'day' ? `day:${link.day}` : `booking:${link.id}`
function parseLink(v: string): ContactLinkInput {
  if (v.startsWith('day:')) return { kind: 'day', day: v.slice(4) }
  if (v.startsWith('booking:')) return { kind: 'booking', id: v.slice(8) }
  return null
}

/**
 * Add or edit a contact (spec 0009, AC-5 to AC-8, AC-11): name, role, phone
 * (typed freely, stored as E.164), WhatsApp, an optional day or booking link,
 * and notes. Where Chrome on Android offers it, "Pick from your contacts"
 * fills name and phone.
 */
export function ContactSheet(props: ContactSheetProps) {
  const { open, onOpenChange, mode, initial, days, bookings } = props
  const formId = React.useId()
  const nameRef = React.useRef<HTMLInputElement>(null)
  const [values, setValues] = React.useState(initial)
  const [errors, setErrors] = React.useState<Partial<Record<keyof ContactFormValues, string>>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [clash, setClash] = React.useState(false)
  const pickerAvailable = mode === 'create' && hasContactPicker()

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
    }
  }

  const set = <K extends keyof ContactFormValues>(k: K, v: ContactFormValues[K]) => {
    setValues((old) => ({ ...old, [k]: v }))
    if (errors[k]) setErrors((old) => ({ ...old, [k]: undefined }))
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
        if (e instanceof ApiRequestError && e.fields) setErrors(e.fields as typeof errors)
        setFormError(errorText(e))
      }
    } finally {
      setSaving(false)
    }
  }

  const check = (): boolean => {
    const found: typeof errors = {}
    if (!values.name.trim()) found.name = 'Give the contact a name'
    if (!normalizePhone(values.phone)) found.phone = PHONE_MESSAGE
    setErrors(found)
    if (found.name) nameRef.current?.focus()
    return Object.keys(found).length === 0
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!check()) return
    await run(() => props.onSave(values))
  }

  const pick = async () => {
    const picked = await pickPhoneContact()
    if (!picked) return
    const e164 = normalizePhone(picked.tel)
    setValues((old) => ({ ...old, name: picked.name || old.name, phone: e164 ?? picked.tel }))
    setErrors(e164 || !picked.tel ? {} : { phone: PHONE_MESSAGE })
  }

  if (clash) {
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Someone deleted this contact"
        description="A companion removed it while you were editing. You can keep your version as a new contact."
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
            <p className="text-heading break-words">{values.name || 'Unnamed contact'}</p>
            <p className="text-body-sm text-muted-foreground">Your edits are still here until you choose.</p>
          </div>
        </div>
        {formError && <FormMessage>{formError}</FormMessage>}
      </ResponsiveSheet>
    )
  }

  const linkMissing =
    values.link?.kind === 'booking' && !bookings.some((b) => values.link?.kind === 'booking' && b.id === values.link.id)

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={mode === 'create' ? 'Add contact' : 'Edit contact'}
      description="Everyone in the trip sees it. Never on the shared itinerary."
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
        {pickerAvailable && (
          <Button type="button" variant="secondary" className="self-start" onClick={() => void pick()}>
            <BookUser aria-hidden />
            Pick from your contacts
          </Button>
        )}
        <Field label="Name" error={errors.name}>
          <Input
            ref={nameRef}
            name="name"
            autoComplete="off"
            maxLength={CAPS.name}
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role">
            <Select value={values.role} onValueChange={(v) => set('role', v as ContactRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_ORDER.map((r) => (
                  <SelectItem key={r} value={r}>
                    {CONTACT_ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Phone" hint={PHONE_HINT} error={errors.phone}>
            <Input
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="e.g. 98765 43210"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              onBlur={() => {
                const e164 = normalizePhone(values.phone)
                if (values.phone.trim() && !e164) setErrors((old) => ({ ...old, phone: PHONE_MESSAGE }))
              }}
            />
          </Field>
        </div>
        <label className="flex min-h-11 items-center justify-between gap-4 rounded-lg bg-muted/60 px-4 py-2">
          <span className="flex flex-col">
            <span className="text-body font-medium">Has WhatsApp</span>
            <span className="text-body-sm text-muted-foreground">Shows a WhatsApp button next to Call</span>
          </span>
          <Switch checked={values.hasWhatsApp} onCheckedChange={(v) => set('hasWhatsApp', v)} />
        </label>
        <Field label="Link to" hint="It also shows on that day in Plan, or in that booking." error={errors.link}>
          <Select value={linkValue(values.link)} onValueChange={(v) => set('link', parseLink(v))}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nothing, just the trip</SelectItem>
              {linkMissing && <SelectItem value={linkValue(values.link)}>A deleted booking</SelectItem>}
              {days.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Days</SelectLabel>
                  {days.map((d, i) => (
                    <SelectItem key={d} value={`day:${d}`}>
                      Day {i + 1} · {formatDayLabel(d)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {bookings.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Bookings</SelectLabel>
                  {bookings.map((b) => (
                    <SelectItem key={b.id} value={`booking:${b.id}`}>
                      {b.title}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Notes" hint="Optional: hours, landmark, what they're booked for.">
          <Textarea
            name="notes"
            maxLength={CAPS.notes}
            value={values.notes}
            onChange={(e) => set('notes', e.target.value)}
          />
        </Field>
        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
