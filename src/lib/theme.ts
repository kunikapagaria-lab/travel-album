import { useEffect } from 'react'

/**
 * The app is dark only. Every screen was already drawn dark, and a light choice
 * only turned some menus, sheets and pages light on top of dark screens
 * (white text on light backgrounds). index.html sets the `dark` class before
 * first paint; this module keeps the old API so callers keep working, and
 * clears any light choice saved on the device by an earlier version.
 */
export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

/** Browser chrome color, matching the dark --background (recorded in design.md). */
export const THEME_COLOR: Record<ResolvedTheme, string> = {
  dark: '#16181c',
  light: '#16181c',
}

if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem('theme')
  } catch {
    // Storage blocked: nothing saved to clear.
  }
  const root = document.documentElement
  root.classList.add('dark')
  root.style.colorScheme = 'dark'
}

const SNAPSHOT = { preference: 'dark' as ThemePreference, resolved: 'dark' as ResolvedTheme }

/** Kept for old callers: there is nothing to choose any more. */
export function setThemePreference(_p: ThemePreference): void {}

export function useTheme() {
  return { ...SNAPSHOT, setThemePreference, toggle: () => undefined }
}

/** Kept for screens that asked for dark browser chrome; the whole app is dark now. */
export function useForceDarkChrome() {
  useEffect(() => undefined, [])
}
