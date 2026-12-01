import { createFileRoute, redirect } from '@tanstack/react-router'
import { parseRedirectSearch } from '@/lib/session'

/**
 * The old signed out welcome screen. Spec 0008 replaced it with the opening
 * screen at `/`; old links land there, keeping where they were headed (AC-4).
 */
export const Route = createFileRoute('/welcome')({
  validateSearch: parseRedirectSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/', search, replace: true })
  },
})
