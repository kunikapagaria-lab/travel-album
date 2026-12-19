import type { LinkOptions } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { NAV_ICONS } from '@/lib/icons'
import { tabSlide } from '@/lib/tab-slide'

/** One trip tab: a router link plus its label and icon (spec 0018, AC-1). */
export type TripTab = LinkOptions & { label: string; icon: LucideIcon }

/**
 * The trip tabs, defined once. There is no separate Today: Plan opens on the day that matters. The phone pill bar and the laptop sidebar
 * both read this list, so they can never disagree. Settings is not a tab.
 * A finished trip shows Summary, Album and Itinerary (spec 0023, AC-2).
 */
export function tripTabs(tripId: string, finished = false): TripTab[] {
  const params = { tripId }
  // A finished trip is its recap, its photos and its plan, in that order.
  if (finished) {
    return [
      { label: 'Summary', icon: NAV_ICONS.summary, to: '/trips/$tripId/summary', params },
      { label: 'Album', icon: NAV_ICONS.album, to: '/trips/$tripId/album', params },
      { label: 'Itinerary', icon: NAV_ICONS.plan, to: '/trips/$tripId/plan', params },
    ]
  }
  return [
    { label: 'Plan', icon: NAV_ICONS.plan, to: '/trips/$tripId/plan', params },
    { label: 'Tickets', icon: NAV_ICONS.tickets, to: '/trips/$tripId/tickets', params },
    { label: 'Prep', icon: NAV_ICONS.prep, to: '/trips/$tripId/prep', params },
    { label: 'Money', icon: NAV_ICONS.money, to: '/trips/$tripId/money', params },
    { label: 'Album', icon: NAV_ICONS.album, to: '/trips/$tripId/album', params },
  ]
}

/** The `viewTransition` of a tab link: the slide between tabs, off when the device asks for less motion. */
export function tabTransition(tabs: readonly { to?: unknown }[]) {
  return {
    types: ({
      fromLocation,
      toLocation,
    }: {
      fromLocation?: { pathname: string }
      toLocation: { pathname: string }
    }) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
      const slide = fromLocation && tabSlide(tabs, fromLocation.pathname, toLocation.pathname)
      return slide ? [slide] : false
    },
  }
}
