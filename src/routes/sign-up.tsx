import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import * as React from 'react'
import { signUpInput, type SignUpInput } from '../../shared/auth'
import { AuthLayout, FormMessage, OrDivider } from '@/components/auth-layout'
import { GoogleButton } from '@/components/google-button'
import { PasswordInput } from '@/components/password-field'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { authClient } from '@/lib/auth-client'
import { AUTH_MESSAGES, authError, type AuthErrorKind } from '@/lib/auth-errors'
import { useOnline } from '@/lib/hooks'
import { parseRedirectSearch, redirectIfSignedIn, refreshSession, safeRedirect, type AuthSearch } from '@/lib/session'

type SignUpSearch = AuthSearch & { email?: string }

export const Route = createFileRoute('/sign-up')({
  validateSearch: (s: Record<string, unknown>): SignUpSearch => ({
    ...parseRedirectSearch(s),
    ...(typeof s.email === 'string' ? { email: s.email } : {}),
  }),
  beforeLoad: ({ context, search }) => redirectIfSignedIn(context.queryClient, search),
  component: SignUpPage,
})

type FieldName = keyof SignUpInput
const FIELD_ORDER: FieldName[] = ['name', 'email', 'password']

/** Create an account (spec 0004, AC-1, AC-2, AC-3, AC-13, AC-14). */
function SignUpPage() {
  const search = Route.useSearch()
  const { queryClient } = Route.useRouteContext()
  const router = useRouter()
  const online = useOnline()
  const target = safeRedirect(search.redirect)
  const redirectOnly: AuthSearch = search.redirect ? { redirect: search.redirect } : {}

  const [values, setValues] = React.useState<SignUpInput>({ name: '', email: search.email ?? '', password: '' })
  const [errors, setErrors] = React.useState<Partial<Record<FieldName, string>>>({})
  const [formError, setFormError] = React.useState<{ kind: AuthErrorKind | 'google'; message: string } | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const nameRef = React.useRef<HTMLInputElement>(null)
  const emailRef = React.useRef<HTMLInputElement>(null)
  const passwordRef = React.useRef<HTMLInputElement>(null)
  const refs = { name: nameRef, email: emailRef, password: passwordRef }

  const set = (k: FieldName) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [k]: e.target.value }))
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const parsed = signUpInput.safeParse(values)
    if (!parsed.success) {
      const next: Partial<Record<FieldName, string>> = {}
      for (const issue of parsed.error.issues) next[issue.path[0] as FieldName] ??= issue.message
      setErrors(next)
      const first = FIELD_ORDER.find((k) => next[k])
      if (first) refs[first].current?.focus()
      return
    }
    setErrors({})
    setSubmitting(true)
    try {
      const { error } = await authClient.signUp.email(parsed.data)
      if (error) {
        setFormError(authError(error))
        setSubmitting(false)
        return
      }
      await refreshSession(queryClient)
      router.history.push(target)
    } catch {
      setFormError(authError(undefined))
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout title="Create your account" line="Takes a minute · Free" search={redirectOnly}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Name" hint="Your trip companions see this." error={errors.name}>
          <Input ref={nameRef} name="name" autoComplete="name" autoCapitalize="words" value={values.name} onChange={set('name')} />
        </Field>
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
        <Field label="Password" hint="At least 8 characters." error={errors.password}>
          <PasswordInput ref={passwordRef} name="password" autoComplete="new-password" value={values.password} onChange={set('password')} />
        </Field>

        {!online && <FormMessage tone="note">{AUTH_MESSAGES.offline}</FormMessage>}
        {formError && (
          <FormMessage>
            {formError.message}{' '}
            {formError.kind === 'exists' && (
              <Link
                to="/sign-in"
                search={{ ...redirectOnly, email: values.email.trim() }}
                className="font-semibold text-foreground underline underline-offset-4"
              >
                Sign in instead
              </Link>
            )}
          </FormMessage>
        )}

        <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!online}>
          Create account
        </Button>
      </form>

      <GoogleButton target={target} disabled={!online} onError={(message) => setFormError({ kind: 'google', message })}>
        {(button) => (
          <>
            <OrDivider />
            {button}
          </>
        )}
      </GoogleButton>

      <p className="text-center text-body-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          to="/sign-in"
          search={redirectOnly}
          className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
