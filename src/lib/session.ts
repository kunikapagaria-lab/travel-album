import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { redirect } from '@tanstack/react-router'

/** The signed in person, as the app sees them (spec 0004). Never a secret. */
export interface SessionUser {
  id: string
  name: string
  email: string
  image: string | null
}

/** `offline` means the server could not be asked; `user` then comes from the device. */
export interface SessionState {
  user: SessionUser | null
  offline: boolean
}

const LAST_USER_KEY = 'auth.lastUser'

/** The person last confirmed by the server on this device, or null. */
export function readLastUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(LAST_USER_KEY)
    if (!raw) return null
    const u = JSON.parse(raw) as Partial<SessionUser>
    if (typeof u.id !== 'string' || typeof u.name !== 'string' || typeof u.email !== 'string') return null
    return { id: u.id, name: u.name, email: u.email, image: typeof u.image === 'string' ? u.image : null }
  } catch {
    return null
  }
}

export function rememberUser(user: SessionUser) {
  try {
    localStorage.setItem(LAST_USER_KEY, JSON.stringify(user))
  } catch {
    // Storage blocked (private mode): offline sign in just won't be remembered.
  }
}

export function forgetUser() {
  try {
    localStorage.removeItem(LAST_USER_KEY)
  } catch {
    // Nothing to forget.
  }
}

/**
 * What the offline cache does when the server answers about the session (spec 0011).
 * Set once in main.tsx; injected so this module never imports the cache (no import cycle).
 */
export interface SessionHooks {
  /** The server said nobody is signed in (AC-4). */
  onSignedOut: () => Promise<void>
  /** The server confirmed this person (AC-4: another person's waiting changes go). */
  onUser: (userId: string) => Promise<void>
}

let hooks: SessionHooks | null = null

export function setSessionHooks(h: SessionHooks) {
  hooks = h
}

async function signedOutByServer(): Promise<SessionState> {
  forgetUser()
  await hooks?.onSignedOut().catch(() => undefined)
  return { user: null, offline: false }
}

/**
 * Reads the session from the server. Only a clear "no session" signs the person
 * out on this device; a network failure or a server error falls back to the
 * remembered person, so the app keeps working offline (AC-9).
 */
export async function fetchSession(fetchImpl: typeof fetch = fetch): Promise<SessionState> {
  let res: Response
  try {
    res = await fetchImpl('/api/auth/get-session', {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
  } catch {
    return { user: readLastUser(), offline: true }
  }
  if (res.status === 401) return signedOutByServer()
  if (!res.ok) return { user: readLastUser(), offline: true }

  let body: { user?: Partial<SessionUser> & { image?: string | null } } | null
  try {
    body = (await res.json()) as typeof body
  } catch {
    return { user: readLastUser(), offline: true }
  }
  const u = body?.user
  if (!u || typeof u.id !== 'string') return signedOutByServer()
  const user: SessionUser = { id: u.id, name: u.name ?? '', email: u.email ?? '', image: u.image ?? null }
  await hooks?.onUser(user.id).catch(() => undefined)
  rememberUser(user)
  return { user, offline: false }
}

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => fetchSession(),
  staleTime: 5 * 60_000,
  retry: false,
})

/** Reads the session again from the server (after sign in or sign up). */
export function refreshSession(queryClient: QueryClient) {
  return queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 })
}

/**
 * Where to go after signing in: `redirect` only when it is a path on this site
 * (AC-7), else home.
 */
export function safeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  if (value === '/api' || value.startsWith('/api/') || value.startsWith('/api?')) return fallback
  return value
}

/** Search params shared by /welcome, /sign-in and /sign-up. */
export interface AuthSearch {
  redirect?: string
}

export function parseRedirectSearch(search: Record<string, unknown>): AuthSearch {
  return typeof search.redirect === 'string' && search.redirect !== '/' ? { redirect: search.redirect } : {}
}

/** beforeLoad for signed out pages: a signed in person goes on to the target (AC-6). */
export async function redirectIfSignedIn(queryClient: QueryClient, search: AuthSearch) {
  const s = await queryClient.ensureQueryData(sessionQuery)
  if (s.user) throw redirect({ href: safeRedirect(search.redirect, '/trips'), replace: true })
}
