import { XIcon } from 'lucide-react'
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
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { useMediaQuery, useRestoreFocus, WIDE_QUERY } from '@/lib/hooks'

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
 * A bottom sheet below 768px (swipe down to close) and a centered dialog from
 * 768px, with the same props and content. The form is picked when it opens and
 * kept while open, even if the window crosses 768px, so typed input is never lost.
 * Focus is trapped inside and returns to the opener on close; Escape closes it.
 */
export function ResponsiveSheet({ open, onOpenChange, title, description, children, footer }: ResponsiveSheetProps) {
  const wideNow = useMediaQuery(WIDE_QUERY)
  const restoreFocus = useRestoreFocus(open)
  const [lockedWide, setLockedWide] = React.useState(wideNow)
  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setLockedWide(wideNow)
  }
  const wide = open ? lockedWide : wideNow
  // Without a description, tell Radix on purpose (passing it always would unlink a real one).
  const noDescription = description ? {} : { 'aria-describedby': undefined }

  if (wide) {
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

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent {...noDescription} onCloseAutoFocus={restoreFocus}>
        <DrawerHeader className="relative pr-16">
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          <DrawerClose
            aria-label="Close"
            className="press absolute top-1 right-3 grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-5" aria-hidden />
          </DrawerClose>
        </DrawerHeader>
        <DrawerBody>{children}</DrawerBody>
        {footer && <DrawerFooter>{footer}</DrawerFooter>}
      </DrawerContent>
    </Drawer>
  )
}
