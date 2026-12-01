import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { SyncStatus } from '@/components/sync-status'
import { sessionQuery } from '@/lib/session'

/**
 * Every signed in page lives under this pathless layout (spec 0004, AC-6).
 * Signed out people go to the opening screen at /, remembering where they were headed (spec 0008).
 */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(sessionQuery)
    if (!session.user) {
      throw redirect({ to: '/', search: { redirect: location.href } })
    }
    return { user: session.user }
  },
  component: AppLayout,
})

function AppLayout() {
  const { data } = useQuery(sessionQuery)
  const navigate = useNavigate()
  const href = useLocation({ select: (l) => l.href })
  const signedOut = data !== undefined && !data.user

  // The server said the session is gone (expired, or signed out elsewhere).
  useEffect(() => {
    if (signedOut) void navigate({ to: '/', search: { redirect: href }, replace: true })
  }, [signedOut, href, navigate])

  return (
    <>
      <Outlet />
      <SyncStatus />
    </>
  )
}
