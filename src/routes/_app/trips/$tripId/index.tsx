import { createFileRoute } from '@tanstack/react-router'

/** The bare trip address. The trip layout sends it on to the plan, or to the photos once the trip is over. */
export const Route = createFileRoute('/_app/trips/$tripId/')({
  component: () => null,
})
