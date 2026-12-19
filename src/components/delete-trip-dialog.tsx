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
import { useOnline, useRestoreFocus } from '@/lib/hooks'
import { errorText, OFFLINE_SAVE } from '@/lib/trips'

type DeleteTripDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tripName: string
  onDelete: () => Promise<unknown>
}

/** Delete a trip for everyone, after one plain confirmation. Needs a connection. */
export function DeleteTripDialog({ open, onOpenChange, tripName, onDelete }: DeleteTripDialogProps) {
  const online = useOnline()
  const restoreFocus = useRestoreFocus(open)
  const [deleting, setDeleting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setError(null)
      setDeleting(false)
    }
  }

  const remove = async () => {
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
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>Delete this trip?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes <strong className="font-semibold text-foreground">{tripName}</strong> and everything in it, for
            everyone in the trip. It cannot be undone.
          </AlertDialogDescription>
        </div>
        {!online && <FormMessage tone="note">{OFFLINE_SAVE}</FormMessage>}
        {error && <FormMessage>{error}</FormMessage>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel asChild>
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={!online}
            loading={deleting}
            onClick={() => void remove()}
          >
            Delete trip
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
