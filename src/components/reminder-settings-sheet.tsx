import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/sonner'
import { ApiRequestError } from '@/lib/api'
import { useOnline } from '@/lib/hooks'
import { reminderSettingsQuery, saveReminderSettings, setTripMuted } from '@/lib/reminder-data'
import { suppressToastsFor, useReminders } from '@/lib/reminders'
import { errorText, OFFLINE_SAVE, tripsQuery } from '@/lib/trips'
import {
  defaultReminderSettings,
  FLIGHT_LEAD_MINUTES,
  LEAD_MINUTES,
  reminderSettingsInput,
  type ReminderSettings,
} from '../../shared/schema/reminder-settings'

interface FormValues {
  beforeItem: boolean
  morningSummary: boolean
  leaveBy: boolean
  leadMinutes: string
  flightLeadMinutes: string
  morningTime: string
}

const toForm = (s: ReminderSettings): FormValues => ({
  beforeItem: s.beforeItem,
  morningSummary: s.morningSummary,
  leaveBy: s.leaveBy,
  leadMinutes: String(s.leadMinutes),
  flightLeadMinutes: String(s.flightLeadMinutes),
  morningTime: s.morningTime,
})

/** A whole number from typed text, or NaN so the schema gives its own message. */
const wholeNumber = (raw: string) => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN)

/**
 * "Reminders" in the account menu (spec 0012, AC-10): which kinds you get, how
 * long before, the morning time, and the trips you have muted. Saving needs a
 * connection; offline it says so.
 */
export function ReminderSettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const online = useOnline()
  const qc = useQueryClient()
  const settings = useQuery({ ...reminderSettingsQuery, enabled: open })
  const trips = useQuery({ ...tripsQuery, enabled: false })
  const { reminders } = useReminders()
  const saved = settings.data ?? defaultReminderSettings()
  const [values, setValues] = React.useState<FormValues>(() => toForm(saved))
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const ids = { before: React.useId(), morning: React.useId(), leave: React.useId() }

  // Start from what is saved each time the sheet opens, and again once the saved settings arrive.
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setValues(toForm(saved))
      setErrors({})
      setFormError(null)
    }
  }
  const [loadedFrom, setLoadedFrom] = React.useState(settings.dataUpdatedAt)
  if (open && settings.dataUpdatedAt !== loadedFrom) {
    setLoadedFrom(settings.dataUpdatedAt)
    setValues(toForm(saved))
  }

  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => {
    setValues((old) => ({ ...old, [k]: v }))
    setErrors((old) => {
      if (!old[k]) return old
      const next = { ...old }
      delete next[k]
      return next
    })
  }

  const nameOf = (tripId: string) => trips.data?.find((t) => t.id === tripId)?.name ?? 'A trip'

  const save = async () => {
    if (!online) {
      setFormError(OFFLINE_SAVE)
      return
    }
    const parsed = reminderSettingsInput.safeParse({
      beforeItem: values.beforeItem,
      morningSummary: values.morningSummary,
      leaveBy: values.leaveBy,
      leadMinutes: wholeNumber(values.leadMinutes),
      flightLeadMinutes: wholeNumber(values.flightLeadMinutes),
      morningTime: values.morningTime,
      mutedTripIds: saved.mutedTripIds,
    })
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const issue of parsed.error.issues) next[String(issue.path[0] ?? '_')] ??= issue.message
      setErrors(next)
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      // Reminders already showing will come back under new keys: they count as toasted, though they stay unread (AC-7).
      suppressToastsFor(reminders)
      await saveReminderSettings(qc, parsed.data)
      toast('Reminder settings saved')
      onOpenChange(false)
    } catch (e) {
      if (e instanceof ApiRequestError && e.fields) setErrors(e.fields)
      setFormError(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const unmute = async (tripId: string) => {
    if (!online) {
      setFormError(OFFLINE_SAVE)
      return
    }
    try {
      suppressToastsFor(reminders)
      await setTripMuted(qc, tripId, false)
      toast(`Reminders on for ${nameOf(tripId)}`)
    } catch (e) {
      setFormError(errorText(e))
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Reminders"
      description="Worked out on your phone, so they also show with no signal. They appear while the app is open."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {!online && <FormMessage tone="note">Saving needs a connection.</FormMessage>}

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">What you get</legend>
          <SwitchRow
            id={ids.before}
            label="Before items"
            hint="A set time before each timed plan item and booking"
            checked={values.beforeItem}
            onChange={(v) => set('beforeItem', v)}
          />
          <SwitchRow
            id={ids.morning}
            label="Morning summary"
            hint="What today holds, each trip morning"
            checked={values.morningSummary}
            onChange={(v) => set('morningSummary', v)}
          />
          <SwitchRow
            id={ids.leave}
            label="Leave by"
            hint="When it is time to set off, if a travel time is set"
            checked={values.leaveBy}
            onChange={(v) => set('leaveBy', v)}
          />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="pb-3 text-label text-muted-foreground">Timing</legend>
          <Field
            label="Lead time (minutes)"
            hint={`${LEAD_MINUTES.min} to ${LEAD_MINUTES.max}. How long before an item or booking.`}
            error={errors.leadMinutes}
          >
            <Input
              name="leadMinutes"
              inputMode="numeric"
              autoComplete="off"
              value={values.leadMinutes}
              onChange={(e) => set('leadMinutes', e.target.value)}
            />
          </Field>
          <Field
            label="Flight lead time (minutes)"
            hint={`${FLIGHT_LEAD_MINUTES.min} to ${FLIGHT_LEAD_MINUTES.max}. Flights need longer.`}
            error={errors.flightLeadMinutes}
          >
            <Input
              name="flightLeadMinutes"
              inputMode="numeric"
              autoComplete="off"
              value={values.flightLeadMinutes}
              onChange={(e) => set('flightLeadMinutes', e.target.value)}
            />
          </Field>
          <Field label="Morning summary time" hint="05:00 to 11:00, India time." error={errors.morningTime}>
            <Input
              name="morningTime"
              type="time"
              min="05:00"
              max="11:00"
              value={values.morningTime}
              onChange={(e) => set('morningTime', e.target.value)}
            />
          </Field>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="pb-3 text-label text-muted-foreground">Muted trips</legend>
          {saved.mutedTripIds.length === 0 ? (
            <p className="px-1 text-body-sm text-muted-foreground">None. Mute a trip from its More tab.</p>
          ) : (
            <ul className="flex flex-col overflow-hidden rounded-xl bg-card shadow-card">
              {saved.mutedTripIds.map((id) => (
                <li key={id} className="flex min-h-14 items-center gap-3 border-b border-border px-4 last:border-b-0">
                  <span className="min-w-0 flex-1 truncate text-body">{nameOf(id)}</span>
                  <Button type="button" variant="ghost" onClick={() => void unmute(id)}>
                    Unmute
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        {formError && <FormMessage>{formError}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex min-h-14 items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-body-sm text-muted-foreground">{hint}</span>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}
