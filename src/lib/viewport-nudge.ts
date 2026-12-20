/**
 * iPhone home screen apps can start with the page area a little shorter than the screen, which leaves a strip at
 * the bottom. iOS measures again when the page moves, which is why it fixed itself on screens that scroll and
 * never on the trips carousel, which is locked to one screen and cannot scroll. This makes the page move by
 * 1px and back, and opens an invisible full screen dialog for a frame, so iOS measures again by itself. Only in the installed app; harmless elsewhere.
 */
function nudge(): void {
  const root = document.documentElement
  // One pixel taller than the screen: just enough for a scroll to happen.
  root.style.minHeight = 'calc(100% + 1px)'
  window.scrollTo(0, 1)
  requestAnimationFrame(() => {
    window.scrollTo(0, 0)
    root.style.minHeight = ''
  })
}

const typing = () => {
  const el = document.activeElement
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
}

/**
 * Opening a trip fixed the strip too, and it does two things the trips screen never does: it opens a full
 * screen modal dialog and runs a view transition. Both make iOS size the page to the real screen, so this does
 * the same, invisibly and for one frame. Skipped while someone is typing (a modal would take their focus).
 */
function reflow(): void {
  if (typing()) return
  const dialog = document.createElement('dialog')
  dialog.setAttribute('data-viewport-nudge', '')
  dialog.setAttribute('aria-hidden', 'true')
  document.body.appendChild(dialog)
  try {
    dialog.showModal()
  } catch {
    // Not supported: the scroll nudge above still runs.
  }
  try {
    document.startViewTransition?.(() => undefined)
  } catch {
    // Not supported.
  }
  requestAnimationFrame(() => {
    dialog.close()
    dialog.remove()
  })
}

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Nudges when the app opens (a few times, as the first layout settles) and whenever it comes back to the front. */
export function startViewportNudge(): void {
  if (typeof window === 'undefined' || !installed()) return
  for (const wait of [0, 300, 1200]) setTimeout(nudge, wait)
  for (const wait of [150, 600, 1800]) setTimeout(reflow, wait)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudge()
  })
  window.addEventListener('pageshow', nudge)
}
