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
      <DialogContent {...noDescription} onCloseAutoFocus={restoreFocus}>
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
