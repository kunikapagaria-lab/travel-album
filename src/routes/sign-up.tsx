import { createFileRoute } from '@tanstack/react-router'
import { AuthLayout } from '@/components/auth-layout'
import { SignUpForm } from '@/components/sign-up-form'
import { parseRedirectSearch, redirectIfSignedIn, type AuthSearch } from '@/lib/session'

type SignUpSearch = AuthSearch & { email?: string }

export const Route = createFileRoute('/sign-up')({
  validateSearch: (s: Record<string, unknown>): SignUpSearch => ({
    ...parseRedirectSearch(s),
    ...(typeof s.email === 'string' ? { email: s.email } : {}),
  }),
  beforeLoad: ({ context, search }) => redirectIfSignedIn(context.queryClient, search),
  component: SignUpPage,
})

/** Create an account (spec 0004, AC-1, AC-2, AC-3, AC-13, AC-14). */
function SignUpPage() {
  const search = Route.useSearch()
  const redirectOnly: AuthSearch = search.redirect ? { redirect: search.redirect } : {}

  return (
    <AuthLayout title="Create your account" line="Takes a minute · Free" search={redirectOnly}>
      <SignUpForm search={search} initialEmail={search.email} />
    </AuthLayout>
  )
}
