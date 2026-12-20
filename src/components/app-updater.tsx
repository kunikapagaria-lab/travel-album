import { useRegisterSW } from 'virtual:pwa-register/react'
import * as React from 'react'

/** How often a running app asks the server whether a new version exists. */
const CHECK_EVERY_MS = 10 * 60 * 1000

/** True while someone is typing: a reload now would throw their words away. */
const typing = () => {
  const el = document.activeElement
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    (el as HTMLElement | null)?.isContentEditable === true
  )
}

/**
 * Keeps the installed app on the newest version without asking.
 *
 * The service worker saves the app on the phone so it opens at once and works offline,
 * which means a launch first shows the saved copy. To keep that from being an old one:
 * - a new version is looked for when the app opens, when it comes back to the front, and every 10 minutes;
 * - once downloaded it takes over at once (`skipWaiting` and `clientsClaim` in vite.config.ts);
 * - the page then reloads one time, held back while you are typing. Changes waiting to send and
 *   photos waiting to upload live in the phone's database, so a reload loses nothing.
 * Renders nothing.
 */
export function AppUpdater() {
  const registration = React.useRef<ServiceWorkerRegistration | undefined>(undefined)

  useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      registration.current = reg
      void reg?.update().catch(() => undefined)
    },
  })

  React.useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    // The very first install also "takes control": that is not an update, so it never reloads.
    const hadController = !!navigator.serviceWorker.controller
    let reloading = false

    const reload = () => {
      if (reloading) return
      if (typing()) {
        document.addEventListener('focusout', () => setTimeout(reload, 300), { once: true })
        return
      }
      reloading = true
      window.location.reload()
    }
    const onControllerChange = () => {
      if (hadController) reload()
    }
    const check = () => void registration.current?.update().catch(() => undefined)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', check)
    const timer = setInterval(check, CHECK_EVERY_MS)
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', check)
      clearInterval(timer)
    }
  }, [])

  return null
}
