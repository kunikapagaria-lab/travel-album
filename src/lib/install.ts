import * as React from 'react'
import { dismissedRecently, installPath, isIos, type InstallPath } from './install-rules'

/**
 * Install the app (spec 0011, AC-1, AC-2). Imported by main.tsx before React
 * renders, so Chrome's one time `beforeinstallprompt` event is never missed.
 */

/** Chrome and Edge only; not in the DOM types. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'installCardDismissedAt'

let deferredPrompt: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function standaloneQuery(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null
}

/** Running as the installed app: standalone display mode, or the iPhone home screen flag. */
function isInstalled(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return Boolean(standaloneQuery()?.matches || nav.standalone)
}

const ios = isIos({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints })

window.addEventListener('beforeinstallprompt', (event) => {
  // Keep it for our own button instead of the browser's mini bar.
  event.preventDefault()
  deferredPrompt = event as BeforeInstallPromptEvent
  notify()
})
window.addEventListener('appinstalled', () => {
  deferredPrompt = null
  notify()
})
standaloneQuery()?.addEventListener('change', notify)

function currentPath(): InstallPath | null {
  return installPath({ installed: isInstalled(), hasPrompt: deferredPrompt !== null, ios })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Running as the installed app right now. */
export function useIsInstalled(): boolean {
  return React.useSyncExternalStore(subscribe, isInstalled)
}

/** How this browser installs the app, or null (already installed, or no way to). */
export function useInstallPath(): InstallPath | null {
  return React.useSyncExternalStore(subscribe, currentPath)
}

/**
 * Opens the browser's own install dialog. The event works once, so it is
 * dropped either way; Chrome sends a fresh one later if you said no.
 */
export async function promptInstall(): Promise<void> {
  const event = deferredPrompt
  if (!event) return
  deferredPrompt = null
  try {
    await event.prompt()
    await event.userChoice
  } finally {
    notify()
  }
}

/** The card is hidden for 30 days after you dismiss it (AC-1). The menu entry ignores this (AC-2). */
export function cardDismissed(now = new Date()): boolean {
  try {
    return dismissedRecently(localStorage.getItem(DISMISS_KEY), now)
  } catch {
    return false
  }
}

export function dismissCard(now = new Date()): void {
  try {
    localStorage.setItem(DISMISS_KEY, now.toISOString())
  } catch {
    // Private mode or storage blocked: the card just shows again next time.
  }
  notify()
}

/** The card should show: an install path exists and it was not dismissed lately. */
export function useInstallCard(): InstallPath | null {
  const path = useInstallPath()
  const dismissed = React.useSyncExternalStore(subscribe, () => cardDismissed())
  return dismissed ? null : path
}
