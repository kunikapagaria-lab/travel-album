import * as React from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useRestoreFocus } from '@/lib/hooks'

type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  body: React.ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** Red confirm button; focus starts on Cancel so Enter never deletes by accident. */
  destructive?: boolean
  onConfirm: () => void
}

/** Ask before doing something that is hard to undo. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const confirmRef = React.useRef<HTMLButtonElement>(null)
  const restoreFocus = useRestoreFocus(open)
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={restoreFocus}
        onOpenAutoFocus={(e) => {
          // Radix focuses Cancel by default; keep that for destructive actions.
          if (!destructive) {
            e.preventDefault()
            confirmRef.current?.focus()
          }
        }}
      >
        <div className="flex flex-col gap-2">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel asChild>
            <Button variant="secondary">{cancelLabel}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button ref={confirmRef} variant={destructive ? 'destructive' : 'primary'} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
