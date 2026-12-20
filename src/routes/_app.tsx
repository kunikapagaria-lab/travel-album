import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Outlet, redirect, useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { Sidebar } from '@/components/sidebar'
import { SyncStatus } from '@/components/sync-status'
import { useMediaQuery } from '@/lib/hooks'
import { hidesSidebar } from '@/lib/sidebar-rules'
import { preloadDevicePhotos } from '@/lib/device-db'
import { startPhotoSync } from '@/lib/photo-sync'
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
  const hideSidebar = useLocation({ select: (l) => hidesSidebar(l.pathname) })
  const signedOut = data !== undefined && !data.user
  // The sidebar is only for wide screens. On a phone it is not built at all, which saves rebuilding it on every screen change.
  const wide = useMediaQuery('(min-width: 1024px)')

  const userId = data?.user?.id
  // Own cover photos are read once, so every cover draws them on the first paint.
  useEffect(() => {
    if (userId) void preloadDevicePhotos(userId)
  }, [userId])

  // Back up album photos and fetch the ones from your other devices, while signed in (spec 0022).
  useEffect(() => {
    if (!userId) return
    const sync = startPhotoSync(userId)
    return () => sync.stop()
  }, [userId])

  // The server said the session is gone (expired, or signed out elsewhere).
  useEffect(() => {
    if (signedOut) void navigate({ to: '/', search: { redirect: href }, replace: true })
  }, [signedOut, href, navigate])

  return (
    <div data-sidebar={hideSidebar ? 'off' : 'on'} className="group/app">
      {/* From 1024px the sidebar (16rem) sits at the left and the page takes the rest (spec 0018, AC-12 to AC-14). */}
      <div className={hideSidebar ? 'no-sidebar' : 'lg:pl-(--sidebar-w)'}>
        <Outlet />
      </div>
      {!hideSidebar && wide && <Sidebar />}
      <SyncStatus />
    </div>
  )
}
