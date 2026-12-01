/**
 * Privacy levels (spec 0002).
 * - private: only the record's ownerId
 * - group: every member of the trip
 * - public: anyone, but only through a published share snapshot
 * - public_if_costs: public only when the owner turns on costs for the share page
 */
export type PrivacyLevel = 'private' | 'group' | 'public' | 'public_if_costs'

/** A level, or a nested map for an object field. `'*'` covers keys not listed. */
export type PrivacyNode = PrivacyLevel | { readonly [key: string]: PrivacyNode }

/**
 * Requires a privacy node for every key of T (optional keys too).
 * Use with `satisfies PrivacyMap<Doc>`: a missing key or an extra key fails the typecheck.
 */
export type PrivacyMap<T> = { readonly [K in keyof Required<T>]: PrivacyNode }

export interface PublicOptions {
  showCosts: boolean
}

function isPublic(level: PrivacyLevel, opts: PublicOptions): boolean {
  return level === 'public' || (level === 'public_if_costs' && opts.showCosts)
}

/** The level that governs a path (array indexes are skipped). Undefined means no level: treat as not public. */
export function levelAt(node: PrivacyNode | undefined, path: readonly (string | number)[]): PrivacyLevel | undefined {
  let current: PrivacyNode | undefined = node
  for (const segment of path) {
    if (current === undefined) return undefined
    if (typeof current === 'string') return current
    if (typeof segment === 'number') continue
    current = current[segment] ?? current['*']
  }
  return typeof current === 'string' ? current : undefined
}

export function isPublicAt(node: PrivacyNode, path: readonly (string | number)[], opts: PublicOptions): boolean {
  const level = levelAt(node, path)
  return level !== undefined && isPublic(level, opts)
}

/**
 * Copies only the public parts of a value, by allowlist. Anything without a
 * public level is left out, so a field nobody classified can never leak.
 */
export function pickPublic(value: unknown, node: PrivacyNode | undefined, opts: PublicOptions): unknown {
  if (node === undefined || value === undefined || value === null) return undefined
  if (typeof node === 'string') return isPublic(node, opts) ? structuredClone(value) : undefined
  if (Array.isArray(value)) {
    return value.map((v) => pickPublic(v, node, opts)).filter((v) => v !== undefined)
  }
  if (typeof value !== 'object') return undefined

  const out: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value)) {
    const picked = pickPublic(v, node[key] ?? node['*'], opts)
    if (picked !== undefined) out[key] = picked
  }
  return Object.keys(out).length > 0 ? out : undefined
}
