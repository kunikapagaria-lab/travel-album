/** What a failed auth call looks like from Better Auth's client. */
export interface AuthErrorLike {
  status?: number
  code?: string
}

export type AuthErrorKind = 'exists' | 'wrong' | 'rate' | 'network' | 'password' | 'other'

export const AUTH_MESSAGES = {
  exists: "There's already an account with this email.",
  wrong: 'Email or password is wrong.',
  rate: 'Too many tries. Wait a moment and try again.',
  network: "Can't reach the server. Check your connection and try again.",
  password: 'Use 8 to 128 characters for your password.',
  other: "Something went wrong. Try again.",
  google: "Google sign in didn't finish. Try again.",
  offline: "You're offline. Connect to sign in.",
} as const

/** Maps a Better Auth error (or a thrown network failure, `undefined`) to the spec's messages. */
export function authError(error: AuthErrorLike | null | undefined): { kind: AuthErrorKind; message: string } {
  const kind = classify(error)
  return { kind, message: AUTH_MESSAGES[kind] }
}

function classify(error: AuthErrorLike | null | undefined): AuthErrorKind {
  if (!error || !error.status) return 'network'
  if (error.status === 429) return 'rate'
  const code = error.code ?? ''
  if (code.startsWith('USER_ALREADY_EXISTS')) return 'exists'
  if (code === 'INVALID_EMAIL_OR_PASSWORD' || error.status === 401) return 'wrong'
  if (code === 'PASSWORD_TOO_SHORT' || code === 'PASSWORD_TOO_LONG') return 'password'
  // The API is down or restarting: same advice as no connection.
  if (error.status >= 500) return 'network'
  return 'other'
}
