/** Full screen pages have no sidebar: the new trip flow and Albums (spec 0018, AC-16). */
export function hidesSidebar(pathname: string): boolean {
  const path = pathname.replace(/\/$/, '')
  return path === '/trips/new' || path === '/albums'
}
