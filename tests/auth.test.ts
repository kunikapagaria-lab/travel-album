import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { signInInput, signUpInput } from '../shared/auth.js'
import { handleError } from '../server/errors.js'
import { isPublicPath, requireUser, type AppEnv } from '../server/guard.js'
import { AUTH_MESSAGES, authError } from '../src/lib/auth-errors.js'
import { fetchSession, readLastUser, rememberUser, safeRedirect } from '../src/lib/session.js'

// A tiny localStorage for the node test environment.
const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  ;(globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  }
})
afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage
})

const ASHA = { id: '665f1c2a9b3e4d5f6a7b8c01', name: 'Asha Rao', email: 'asha@example.com', image: null }
const respond = (status: number, body?: unknown) => async () =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('safeRedirect (AC-7)', () => {
  it('keeps paths on this site', () => {
    expect(safeRedirect('/')).toBe('/')
    expect(safeRedirect('/trips/abc?tab=bookings')).toBe('/trips/abc?tab=bookings')
  })
  it.each([
    undefined,
    42,
    '',
    'trips',
    '//evil.com',
    'https://evil.com',
    '/\\evil.com',
    '/api',
    '/api/auth/sign-out',
    '/api?x=1',
  ])('falls back to / for %s', (value) => expect(safeRedirect(value)).toBe('/'))
  it('supports a custom fallback such as /trips', () => {
    expect(safeRedirect(undefined, '/trips')).toBe('/trips')
    expect(safeRedirect('//evil.com', '/trips')).toBe('/trips')
    expect(safeRedirect('/join/abc', '/trips')).toBe('/join/abc')
  })
})

describe('auth error messages (AC-3, AC-4, AC-11, AC-14)', () => {
  it('maps Better Auth codes to the spec wording', () => {
    expect(authError({ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' }).message).toBe('Email or password is wrong.')
    expect(authError({ status: 422, code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }).kind).toBe('exists')
    expect(authError({ status: 422, code: 'USER_ALREADY_EXISTS' }).message).toBe(AUTH_MESSAGES.exists)
    expect(authError({ status: 429 }).message).toBe('Too many tries. Wait a moment and try again.')
    expect(authError({ status: 400, code: 'PASSWORD_TOO_SHORT' }).kind).toBe('password')
  })
  it('treats no status and server errors as a connection problem', () => {
    expect(authError(undefined).kind).toBe('network')
    expect(authError({ status: 0 }).kind).toBe('network')
    expect(authError({ status: 502 }).kind).toBe('network')
  })
})

describe('sign up and sign in checks (AC-2)', () => {
  it('trims the name and enforces lengths', () => {
    expect(signUpInput.parse({ name: '  Asha  ', email: 'a@b.co', password: '12345678' }).name).toBe('Asha')
    expect(signUpInput.safeParse({ name: '   ', email: 'a@b.co', password: '12345678' }).success).toBe(false)
    expect(signUpInput.safeParse({ name: 'x'.repeat(61), email: 'a@b.co', password: '12345678' }).success).toBe(false)
    expect(signUpInput.safeParse({ name: 'Asha', email: 'not-an-email', password: '12345678' }).success).toBe(false)
    expect(signUpInput.safeParse({ name: 'Asha', email: 'a@b.co', password: '1234567' }).success).toBe(false)
    expect(signUpInput.safeParse({ name: 'Asha', email: 'a@b.co', password: 'x'.repeat(129) }).success).toBe(false)
  })
  it('sign in only needs a password, any length', () => {
    expect(signInInput.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true)
    expect(signInInput.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false)
  })
})

describe('fetchSession (AC-9)', () => {
  it('a session from the server is used and remembered', async () => {
    const s = await fetchSession(respond(200, { user: ASHA, session: {} }) as typeof fetch)
    expect(s).toEqual({ user: ASHA, offline: false })
    expect(readLastUser()).toEqual(ASHA)
  })
  it('the server saying "no session" signs out and forgets', async () => {
    rememberUser(ASHA)
    expect(await fetchSession(respond(200, null) as typeof fetch)).toEqual({ user: null, offline: false })
    expect(readLastUser()).toBeNull()
    rememberUser(ASHA)
    expect(await fetchSession(respond(401) as typeof fetch)).toEqual({ user: null, offline: false })
    expect(readLastUser()).toBeNull()
  })
  it('no network keeps the remembered person', async () => {
    rememberUser(ASHA)
    const failing = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    expect(await fetchSession(failing)).toEqual({ user: ASHA, offline: true })
    expect(await fetchSession(respond(502) as typeof fetch)).toEqual({ user: ASHA, offline: true })
  })
  it('no network and nobody remembered means signed out', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    expect(await fetchSession(failing)).toEqual({ user: null, offline: true })
  })
})

describe('API guard (AC-15)', () => {
  const app = new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('user', c.req.header('x-test-user') ? ASHA : null)
      if (isPublicPath(c.req.path)) return next()
      return requireUser(c, next)
    })
    .get('/api/trips', (c) => c.json({ ok: true }))
    .get('/api/health', (c) => c.json({ ok: true }))
  app.onError(handleError)

  it('answers 401 in the standard error shape without a session', async () => {
    const res = await app.request('/api/trips')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: { code: 'unauthorized', message: 'Sign in first' } })
  })
  it('lets a signed in request through', async () => {
    expect((await app.request('/api/trips', { headers: { 'x-test-user': '1' } })).status).toBe(200)
  })
  it('keeps public paths open', async () => {
    expect((await app.request('/api/health')).status).toBe(200)
    expect(isPublicPath('/api/auth/sign-in/email')).toBe(true)
    expect(isPublicPath('/api/config')).toBe(true)
    expect(isPublicPath('/api/authx')).toBe(false)
  })
})
