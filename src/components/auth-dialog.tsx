import * as React from 'react'
import { SignInForm } from '@/components/sign-in-form'
import { SignUpForm } from '@/components/sign-up-form'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { AuthSearch } from '@/lib/session'

export type AuthMode = 'sign-in' | 'sign-up'

type AuthDialogProps = {
  mode: AuthMode | null
  onModeChange: (mode: AuthMode | null) => void
  search: AuthSearch
}

const DIALOG_COPY: Record<AuthMode, { title: string; subtitle: string }> = {
  'sign-up': { title: 'Create your account', subtitle: 'Takes a minute · Free' },
  'sign-in': { title: 'Welcome back', subtitle: 'Sign in to your trips' },
}

/** Black auth dialog opened from the home screen for both sign-in and sign-up. */
export function AuthDialog({ mode, onModeChange, search }: AuthDialogProps) {
  const [prefillEmail, setPrefillEmail] = React.useState<string | undefined>(undefined)

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setPrefillEmail(undefined)
      onModeChange(null)
    }
  }

  const copy = mode ? DIALOG_COPY[mode] : null

  return (
    <Dialog open={mode !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md border-white/15 bg-black/95 text-foreground">
        {mode && copy && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display text-3xl font-normal">{copy.title}</DialogTitle>
              <DialogDescription className="text-label tracking-[0.06em]">{copy.subtitle}</DialogDescription>
            </DialogHeader>
            <DialogBody>
              {mode === 'sign-up' ? (
                <SignUpForm
                  search={search}
                  onSuccess={() => handleOpenChange(false)}
                  onSwitchToSignIn={(email) => {
                    setPrefillEmail(email)
                    onModeChange('sign-in')
                  }}
                />
              ) : (
                <SignInForm
                  key={prefillEmail ?? 'sign-in'}
                  search={search}
                  initialEmail={prefillEmail}
                  onSuccess={() => handleOpenChange(false)}
                  onSwitchToSignUp={() => {
                    setPrefillEmail(undefined)
                    onModeChange('sign-up')
                  }}
                />
              )}
            </DialogBody>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
