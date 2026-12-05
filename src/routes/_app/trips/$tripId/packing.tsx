import { createFileRoute, redirect } from '@tanstack/react-router'
import { redirectFor } from '@/lib/trip-redirects'

/** Old path (spec 0018, AC-18): replaces itself with the new screen, keeping the search string. */
export const Route = createFileRoute('/_app/trips/$tripId/packing')({
  beforeLoad: ({ params, search }) => {
    const target = redirectFor('packing')
    if (!target) return
    throw redirect({
      to: `/trips/$tripId/${target.to}` as '/trips/$tripId/prep',
      params: { tripId: params.tripId },
      search: search as never,
      hash: target.hash,
      replace: true,
    })
  },
})
