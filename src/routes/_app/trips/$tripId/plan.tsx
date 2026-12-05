import { createFileRoute } from '@tanstack/react-router'
import { PlanView } from '@/components/plan-view'
import { bookingsQuery } from '@/lib/bookings'
import { contactsQuery } from '@/lib/contacts'
import { itemsQuery } from '@/lib/items'

export const Route = createFileRoute('/_app/trips/$tripId/plan')({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(itemsQuery(params.tripId))
    void context.queryClient.prefetchQuery(bookingsQuery(params.tripId))
    void context.queryClient.prefetchQuery(contactsQuery(params.tripId))
  },
  // A reminder opens the plan on its day (spec 0012, AC-6).
  validateSearch: (search: Record<string, unknown>): { day?: string } =>
    typeof search.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(search.day) ? { day: search.day } : {},
  component: PlanTab,
})

function PlanTab() {
  const { tripId } = Route.useParams()
  const { day: targetDay } = Route.useSearch()
  return <PlanView tripId={tripId} targetDay={targetDay} />
}
