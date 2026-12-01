/**
 * The rules for the install nudge (spec 0011, AC-1, AC-2). Pure, so tests can
 * check them without a browser; install.ts reads the browser and holds the state.
 */

/** How long a dismissed install card stays hidden (AC-1). */
export const DISMISS_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * `native`: the browser's own install dialog. `guide`: the Share, Add to Home Screen steps.
 * `menu`: install from the browser's own menu, for the account menu entry when the
 * browser has not offered a dialog (never returned by `installPath`, so the card stays hidden).
 */
export type InstallPath = 'native' | 'guide' | 'menu'

type DeviceHints = { userAgent: string; platform: string; maxTouchPoints: number }

/**
 * Any iPhone or iPad browser (all of them are WebKit underneath). iPad Safari
 * reports a desktop Mac user agent, so a Mac with a touch screen counts too.
 */
export function isIos({ userAgent, platform, maxTouchPoints }: DeviceHints): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  return platform === 'MacIntel' && maxTouchPoints > 1
}

/**
 * Which way this browser installs the app, or null when it can't (or already did).
 * A captured `beforeinstallprompt` wins; iOS gets the guide; anything else has no path.
 */
export function installPath(state: { installed: boolean; hasPrompt: boolean; ios: boolean }): InstallPath | null {
  if (state.installed) return null
  if (state.hasPrompt) return 'native'
  if (state.ios) return 'guide'
  return null
}

/** The card was dismissed less than 30 days ago. An unreadable value counts as never dismissed. */
export function dismissedRecently(dismissedAt: string | null, now: Date): boolean {
  if (!dismissedAt) return false
  const at = Date.parse(dismissedAt)
  if (Number.isNaN(at)) return false
  return now.getTime() - at < DISMISS_DAYS * DAY_MS
}
