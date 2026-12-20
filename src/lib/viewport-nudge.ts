/**
 * iPhone home screen apps can start with the page area a little shorter than the screen, which leaves a strip at
 * the bottom. iOS measures again when the page moves, which is why it fixed itself on screens that scroll and
 * never on the trips carousel, which is locked to one screen and cannot scroll. This makes the page move by
 * 1px and back, so iOS measures again by itself. Only in the installed app; harmless elsewhere.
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

const installed = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Nudges when the app opens (a few times, as the first layout settles) and whenever it comes back to the front. */
export function startViewportNudge(): void {
  if (typeof window === 'undefined' || !installed()) return
  for (const wait of [0, 300, 1200]) setTimeout(nudge, wait)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudge()
  })
  window.addEventListener('pageshow', nudge)
}
