import { createFileRoute, redirect } from '@tanstack/react-router'
import { tripQuery } from '@/lib/trips'

/** The bare trip address. Sends it straight on to the plan, or to the summary once the trip is over. */
export const Route = createFileRoute('/_app/trips/$tripId/')({
  beforeLoad: async ({ context, params }) => {
    const trip = await context.queryClient.ensureQueryData(tripQuery(params.tripId)).catch(() => null)
    if (!trip) return
    throw redirect({
      to: trip.stage === 'completed' ? '/trips/$tripId/summary' : '/trips/$tripId/plan',
      params: { tripId: params.tripId },
      replace: true,
    })
  },
  component: () => null,
})
