import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router'
import { NotFound } from '@/components/empty-state'
import { ReminderEffects } from '@/components/reminder-bell'
import { UpdatePrompt } from '@/components/update-prompt'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

export interface RouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
})

function RootLayout() {
  return (
    <TooltipProvider>
      <Outlet />
      <ReminderEffects />
      <UpdatePrompt />
      <Toaster />
    </TooltipProvider>
  )
}
