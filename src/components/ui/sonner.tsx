import { CircleAlert, CircleCheck, Info, Loader2, TriangleAlert } from 'lucide-react'
import { useRouterState } from '@tanstack/react-router'
import * as React from 'react'
import { toast, Toaster as Sonner } from 'sonner'
import { useTheme } from '@/lib/theme'

/**
 * The one toaster, mounted in the root route. Bottom center, just above the
 * pill bar (AppShell sets --toast-offset), at most 420px wide, swipe to dismiss,
 * one optional action (e.g. Undo). Call `toast('Copied')` from anywhere.
 * Toasts clear when the screen changes.
 */
function Toaster() {
  const { resolved } = useTheme()
  // A toast belongs to the screen it came from: changing screens clears it, so none carries over or covers the next page.
  const path = useRouterState({ select: (st) => st.location.pathname })
  React.useEffect(() => {
    toast.dismiss()
  }, [path])
  return (
    <Sonner
      theme={resolved}
      position="bottom-center"
      offset={{ bottom: 'var(--toast-offset)' }}
      mobileOffset={{ bottom: 'var(--toast-offset)' }}
      gap={8}
      className="toaster"
      icons={{
        success: <CircleCheck className="size-5 text-success-foreground" aria-hidden />,
        info: <Info className="size-5" aria-hidden />,
        warning: <TriangleAlert className="size-5 text-warning-foreground" aria-hidden />,
        error: <CircleAlert className="size-5 text-destructive" aria-hidden />,
        loading: <Loader2 className="size-5 animate-spin" aria-hidden />,
      }}
      toastOptions={{
        // Short, so it sits over the buttons above the bar as briefly as possible. Undo toasts set their own time.
        duration: 3000,
        classNames: {
          toast:
            'rounded-full! border! border-border! bg-popover! text-popover-foreground! shadow-float! px-5! py-3! min-h-14! gap-3! font-sans!',
          title: 'text-body! font-medium!',
          description: 'text-body-sm! text-muted-foreground!',
          actionButton:
            'h-11! rounded-full! bg-primary! px-4! text-body! font-semibold! text-primary-foreground! -my-1.5! -mr-2!',
          cancelButton: 'h-11! rounded-full! bg-muted! px-4! text-body! text-foreground! -my-1.5!',
        },
      }}
      style={{ '--width': 'min(420px, calc(100vw - 2rem))' } as React.CSSProperties}
    />
  )
}

export { toast, Toaster }
