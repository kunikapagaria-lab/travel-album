import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useOnline, useRestoreFocus } from '@/lib/hooks'
import { nameMatches } from '@/lib/trip-form'
import { errorText, OFFLINE_SAVE } from '@/lib/trips'

type DeleteTripDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tripName: string
  onDelete: () => Promise<unknown>
}

/** Delete a trip for everyone. The red button works only after typing the trip's name (AC-12). */
export function DeleteTripDialog({ open, onOpenChange, tripName, onDelete }: DeleteTripDialogProps) {
  const online = useOnline()
  const restoreFocus = useRestoreFocus(open)
  const [typed, setTyped] = React.useState('')
  const [deleting, setDeleting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setTyped('')
      setError(null)
      setDeleting(false)
    }
  }

  const matches = nameMatches(typed, tripName)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!matches || !online) return
    setDeleting(true)
    setError(null)
    try {
      await onDelete()
    } catch (err) {
      setError(errorText(err))
      setDeleting(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent onCloseAutoFocus={restoreFocus}>
        <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <AlertDialogTitle>Delete this trip?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes <strong className="font-semibold text-foreground">{tripName}</strong> and everything in it,
              for everyone in the trip. It cannot be undone.
            </AlertDialogDescription>
          </div>
          <Field label={`Type ${tripName} to confirm`}>
            <Input
              name="confirmName"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </Field>
          {!online && <FormMessage tone="note">{OFFLINE_SAVE}</FormMessage>}
          {error && <FormMessage>{error}</FormMessage>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogCancel asChild>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={!matches || !online} loading={deleting}>
              Delete trip
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
