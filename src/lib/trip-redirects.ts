/**
 * Old trip paths and where they go now (spec 0018, AC-18). Pure data, so a
 * test can check the table without a router. `hash` is the Prep section.
 */
export const OLD_TRIP_PATHS = {
  more: { to: 'settings' },
  budget: { to: 'money' },
  packing: { to: 'prep', hash: 'packing' },
  todos: { to: 'prep', hash: 'todos' },
} as const satisfies Record<string, { to: string; hash?: string }>

/** The new path (and hash) for an old trip sub path, or null when it is not an old one. */
export function redirectFor(oldSegment: string): { to: string; hash?: string } | null {
  return Object.hasOwn(OLD_TRIP_PATHS, oldSegment) ? OLD_TRIP_PATHS[oldSegment as keyof typeof OLD_TRIP_PATHS] : null
}
