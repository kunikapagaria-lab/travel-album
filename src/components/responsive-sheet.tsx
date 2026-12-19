import * as React from 'react'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useRestoreFocus } from '@/lib/hooks'

type ResponsiveSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  /** Buttons at the bottom (primary action last). */
  footer?: React.ReactNode
}

/**
 * Opening a sheet puts focus on its first field, not on the first focusable
 * thing, which can be a small info icon whose tooltip then covers the form.
 * With no field, Radix's own choice stands.
 */
function focusFirstField(e: Event) {
  const root = e.currentTarget as HTMLElement | null
  const field = root?.querySelector<HTMLElement>(
    'input:not([type=hidden]):not([type=file]):not([disabled]), textarea:not([disabled]), [role=combobox]:not([disabled])',
  )
  if (!field) return
  e.preventDefault()
  field.focus({ preventScroll: true })
}

/**
 * A pop up with a title, a scrolling body and buttons: a centred glass panel on
 * every screen size. Focus is trapped inside and returns to the opener on close;
 * Escape closes it.
 */
export function ResponsiveSheet({ open, onOpenChange, title, description, children, footer }: ResponsiveSheetProps) {
  const restoreFocus = useRestoreFocus(open)
  // Without a description, tell Radix on purpose (passing it always would unlink a real one).
  const noDescription = description ? {} : { 'aria-describedby': undefined }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...noDescription} onOpenAutoFocus={focusFirstField} onCloseAutoFocus={restoreFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}
