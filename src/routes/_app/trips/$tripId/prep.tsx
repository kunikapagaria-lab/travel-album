import { createFileRoute, useLocation } from '@tanstack/react-router'
import * as React from 'react'
import { PackingSection } from '@/components/packing-section'
import { TodoSection } from '@/components/todo-section'
import { packingQuery } from '@/lib/packing'
import { todosQuery } from '@/lib/todos'

export const Route = createFileRoute('/_app/trips/$tripId/prep')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(packingQuery(params.tripId))
    void context.queryClient.prefetchQuery(todosQuery(params.tripId))
  },
  component: PrepPage,
})

/**
 * Prep (spec 0018, AC-4, AC-5): Packing, then To do, stacked on one page. Each
 * section keeps its own state, add box, sheets and offline behaviour. A hash
 * (`#packing`, `#todos`) scrolls that section's heading into view.
 */
function PrepPage() {
  const { tripId } = Route.useParams()
  const hash = useLocation({ select: (l) => l.hash })

  // The sections load their lists after first paint, so scroll again once the page settles.
  React.useEffect(() => {
    if (!hash) return
    const go = () => document.getElementById(hash)?.scrollIntoView({ block: 'start' })
    go()
    const timers = [150, 500].map((ms) => window.setTimeout(go, ms))
    return () => timers.forEach(window.clearTimeout)
  }, [hash])

  return (
    <>
      <section aria-label="Packing" className="flex flex-col gap-2">
        <PackingSection tripId={tripId} />
      </section>
      <section aria-label="To do" className="flex flex-col gap-2 border-t pt-4">
        <TodoSection tripId={tripId} />
      </section>
    </>
  )
}
