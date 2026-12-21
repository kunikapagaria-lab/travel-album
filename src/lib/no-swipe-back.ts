/**
 * Turns off iOS's own edge swipe (back and forward) so it cannot pull you out of the app
 * or off a screen by accident. A touch that starts in the narrow strip along either side
 * edge is not handed to the browser's gesture. CSS `overscroll-behavior` does not stop
 * this one, only cancelling the touch does.
 */
const EDGE_PX = 20

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

if (typeof window !== 'undefined' && isIos()) {
  document.addEventListener(
    'touchstart',
    (e) => {
      const t = e.touches[0]
      if (!t || e.touches.length !== 1) return
      if (t.clientX <= EDGE_PX || t.clientX >= window.innerWidth - EDGE_PX) e.preventDefault()
    },
    { passive: false },
  )
}
