import { createFileRoute } from '@tanstack/react-router'
import { AuthLayout } from '@/components/auth-layout'
import { SignInForm } from '@/components/sign-in-form'
import { parseRedirectSearch, redirectIfSignedIn, type AuthSearch } from '@/lib/session'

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

/** Sign in with email and password, or Google (spec 0004, AC-4, AC-5, AC-12, AC-13, AC-14). */
function SignInPage() {
  const search = Route.useSearch()
  const redirectOnly: AuthSearch = search.redirect ? { redirect: search.redirect } : {}

  return (
    <AuthLayout title="Welcome back" line="Sign in to your trips" search={redirectOnly}>
      <SignInForm search={search} initialEmail={search.email} initialError={search.error} />
    </AuthLayout>
  )
}
