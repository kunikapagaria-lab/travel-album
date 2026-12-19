import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { AUTH_MESSAGES } from '@/lib/auth-errors'

/** The Google "G", drawn in the text color so it follows the tokens. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="currentColor">
      <path d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.7 14.55 2.75 12 2.75 6.9 2.75 2.75 6.9 2.75 12S6.9 21.25 12 21.25c5.34 0 8.88-3.75 8.88-9.04 0-.6-.07-1.06-.15-1.51Z" />
    </svg>
  )
}

export const configQuery = {
  queryKey: ['config'],
  queryFn: async () => (await api.config.$get()).json(),
  staleTime: Infinity,
  retry: false,
} as const

type GoogleButtonProps = {
  /** Where to land after Google (already passed through safeRedirect). */
  target: string
  disabled?: boolean
  onError: (message: string) => void
}

/**
 * "Continue with Google", shown only when the server has Google keys (AC-5).
 * Renders nothing (and no divider) until the config says yes.
 */
export function GoogleButton({
  target,
  disabled,
  onError,
  children,
}: GoogleButtonProps & { children?: (button: React.ReactNode) => React.ReactNode }) {
  const config = useQuery(configQuery)
  const [loading, setLoading] = React.useState(false)
  if (!config.data?.googleSignIn) return null

  const start = async () => {
    setLoading(true)
    try {
      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: target,
        errorCallbackURL: '/sign-in?error=google',
      })
      if (error) {
        setLoading(false)
        onError(AUTH_MESSAGES.google)
      }
      // On success the browser is on its way to Google.
    } catch {
      setLoading(false)
      onError(AUTH_MESSAGES.network)
    }
  }

  const button = (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className="w-full"
      loading={loading}
      disabled={disabled}
      onClick={start}
    >
      <GoogleMark />
      Continue with Google
    </Button>
  )
  return <>{children ? children(button) : button}</>
}
