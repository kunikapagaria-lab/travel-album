import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import * as React from 'react'
import { signInInput, type SignInInput } from '../../shared/auth'
import { AuthLayout, FormMessage, OrDivider } from '@/components/auth-layout'
import { GoogleButton } from '@/components/google-button'
import { PasswordInput } from '@/components/password-field'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import { AUTH_MESSAGES, authError } from '@/lib/auth-errors'
import { useOnline } from '@/lib/hooks'
import { parseRedirectSearch, redirectIfSignedIn, refreshSession, safeRedirect, type AuthSearch } from '@/lib/session'

type SignInSearch = AuthSearch & { email?: string; error?: 'google' }

export const Route = createFileRoute('/sign-in')({
  validateSearch: (s: Record<string, unknown>): SignInSearch => ({
    ...parseRedirectSearch(s),
    ...(typeof s.email === 'string' ? { email: s.email } : {}),
    ...(s.error === 'google' ? { error: 'google' as const } : {}),
  }),
  beforeLoad: ({ context, search }) => redirectIfSignedIn(context.queryClient, search),
  component: SignInPage,
})

type FieldName = keyof SignInInput

/** Sign in with email and password, or Google (spec 0004, AC-4, AC-5, AC-12, AC-13, AC-14). */
function SignInPage() {
  const search = Route.useSearch()
  const { queryClient } = Route.useRouteContext()
  const router = useRouter()
  const online = useOnline()
  const target = safeRedirect(search.redirect)
  const redirectOnly: AuthSearch = search.redirect ? { redirect: search.redirect } : {}

  const [values, setValues] = React.useState<SignInInput>({ email: search.email ?? '', password: '' })
  const [errors, setErrors] = React.useState<Partial<Record<FieldName, string>>>({})
  const [formError, setFormError] = React.useState<string | null>(search.error === 'google' ? AUTH_MESSAGES.google : null)
  const [submitting, setSubmitting] = React.useState(false)
  const [forgotOpen, setForgotOpen] = React.useState(false)
  const emailRef = React.useRef<HTMLInputElement>(null)
  const passwordRef = React.useRef<HTMLInputElement>(null)

  // Arriving from "Sign in instead" with the email filled in: start on the password.
  React.useEffect(() => {
    if (search.email) passwordRef.current?.focus()
  }, [search.email])

  const set = (k: FieldName) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }))
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const parsed = signInInput.safeParse(values)
    if (!parsed.success) {
      const next: Partial<Record<FieldName, string>> = {}
      for (const issue of parsed.error.issues) next[issue.path[0] as FieldName] ??= issue.message
      setErrors(next)
      ;(next.email ? emailRef : passwordRef).current?.focus()
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      const { error } = await authClient.signIn.email(parsed.data)
      if (error) {
        setFormError(authError(error).message)
        setSubmitting(false)
        return
      }
      await refreshSession(queryClient)
      router.history.push(target)
    } catch {
      setFormError(authError(undefined).message)
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Welcome back" line="Sign in to your trips" search={redirectOnly}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Email" error={errors.email}>
          <Input
            ref={emailRef}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={values.email}
            onChange={set('email')}
          />
        </Field>
        <div className="flex flex-col gap-1">
          <Field label="Password" error={errors.password}>
            <PasswordInput
              ref={passwordRef}
              name="password"
              autoComplete="current-password"
              value={values.password}
              onChange={set('password')}
            />
          </Field>
          <button
            type="button"
            aria-expanded={forgotOpen}
            aria-controls="forgot-note"
            onClick={() => setForgotOpen((o) => !o)}
            className="inline-flex min-h-11 items-center self-start rounded-sm px-1 text-body-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Forgot password?
          </button>
          {forgotOpen && (
            <p id="forgot-note" className="rounded-lg bg-muted px-4 py-3 text-body-sm text-foreground">
              There&apos;s no reset email yet. If your email is a Gmail address, use Continue with Google. Otherwise, ask
              the app owner to reset your password.
            </p>
          )}
        </div>

        {!online && <FormMessage tone="note">{AUTH_MESSAGES.offline}</FormMessage>}
        {formError && <FormMessage>{formError}</FormMessage>}

        <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!online}>
          Sign in
        </Button>
      </form>

      <GoogleButton target={target} disabled={!online} onError={setFormError}>
        {(button) => (
          <>
            <OrDivider />
            {button}
          </>
        )}
      </GoogleButton>

      <p className="text-center text-body-sm text-muted-foreground">
        New here?{' '}
        <Link
          to="/sign-up"
          search={redirectOnly}
          className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  )
}
