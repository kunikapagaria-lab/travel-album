/** Which way the trip tabs slide (pure, so a test can check it without a browser). */

/** `tab-forward` goes to a tab further right in the bar, `tab-back` to one further left. */
export type TabSlide = 'tab-forward' | 'tab-back'

/** Which way moving between two paths slides, judged by the bar's order; null when either is not a tab. */
export function tabSlide(tabs: readonly { to?: unknown }[], fromPath: string, toPath: string): TabSlide | null {
  const last = (path: string) => path.replace(/\/$/, '').split('/').pop()
  const index = (path: string) => tabs.findIndex((t) => last(String(t.to)) === last(path))
  const from = index(fromPath)
  const to = index(toPath)
  if (from < 0 || to < 0 || from === to) return null
  return to > from ? 'tab-forward' : 'tab-back'
}
