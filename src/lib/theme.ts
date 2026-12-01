import { useCallback, useEffect, useSyncExternalStore } from 'react'

/**
 * Theme switching (spec 0003). The preference is per device, in localStorage
 * under `theme`, and never leaves the device. index.html applies it before
 * first paint; this module keeps it in sync afterwards.
 */
export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'theme'

/** Browser chrome colors, matching each theme's --background (recorded in design.md). */
export const THEME_COLOR: Record<ResolvedTheme, string> = {
  dark: '#16181c',
  light: '#fbfaf7',
}

const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

function writePreference(p: ThemePreference) {
  try {
    if (p === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, p)
  } catch {
    // Storage blocked (private mode): the choice lasts for this page only.
  }
}

let preference: ThemePreference = readPreference()
/** How many mounted screens force dark browser chrome (the welcome screen). */
let forceDarkChrome = 0
const listeners = new Set<() => void>()

function resolve(p: ThemePreference): ResolvedTheme {
  if (p === 'system') return darkQuery?.matches ? 'dark' : 'light'
  return p
}

let snapshot = { preference, resolved: resolve(preference) }

function apply() {
  const resolved = resolve(preference)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', THEME_COLOR[forceDarkChrome > 0 ? 'dark' : resolved])
  if (snapshot.preference !== preference || snapshot.resolved !== resolved) {
    snapshot = { preference, resolved }
    for (const l of listeners) l()
  }
}

if (darkQuery) {
  // Follow the device only while the preference is 'system'.
  darkQuery.addEventListener('change', () => {
    if (preference === 'system') apply()
  })
  // Another tab changed the preference.
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      preference = readPreference()
      apply()
    }
  })
  apply()
}

export function setThemePreference(p: ThemePreference) {
  preference = p
  writePreference(p)
  apply()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useTheme() {
  const state = useSyncExternalStore(subscribe, () => snapshot)
  const toggle = useCallback(() => setThemePreference(resolve(preference) === 'dark' ? 'light' : 'dark'), [])
  return { preference: state.preference, resolved: state.resolved, setThemePreference, toggle }
}

/** Keeps the browser chrome dark while the calling screen is mounted (the always dark welcome screen). */
export function useForceDarkChrome() {
  useEffect(() => {
    forceDarkChrome++
    apply()
    return () => {
      forceDarkChrome--
      apply()
    }
  }, [])
}
