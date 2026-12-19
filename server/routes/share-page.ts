import { Hono } from 'hono'
import type { AppEnv } from '../guard.js'
import { getPublicShare } from '../share/share.js'
import { headFor, sharePageHtml } from '../share/page-head.js'
import { ApiError } from '../errors.js'
import type { PublicShare } from '../../shared/schema/index.js'

let template: { html: string; at: number } | null = null
const TEMPLATE_MS = 5 * 60 * 1000

/** The app's own index.html from the same deployment. Kept a few minutes: it only changes with a deploy. */
async function indexHtml(origin: string): Promise<string> {
  if (template && Date.now() - template.at < TEMPLATE_MS) return template.html
  const res = await fetch(new URL('/index.html', origin))
  if (!res.ok) throw new Error(`index.html answered ${res.status}`)
  template = { html: await res.text(), at: Date.now() }
  return template.html
}

/**
 * GET /s/:slug (spec 0024, AC-14). Serves the app with the trip's name and cover in
 * the head, so a link pasted into a chat shows a title and a picture. The page itself
 * still loads its data from /api/public like any visitor. Mounted outside /api.
 */
export const sharePageRoutes = new Hono<AppEnv>().get('/s/:slug', async (c) => {
  const slug = c.req.param('slug')
  let share: PublicShare | null = null
  try {
    share = await getPublicShare(slug)
  } catch (e) {
    if (!(e instanceof ApiError && e.code === 'not_found')) throw e
  }
  const url = new URL(c.req.url)
  let html: string
  try {
    html = sharePageHtml(await indexHtml(url.origin), headFor(share), `${url.origin}/s/${slug}`)
  } catch {
    return c.text('This page could not load. Try again in a moment.', 502)
  }
  c.header('Cache-Control', 'public, max-age=60')
  c.header('X-Robots-Tag', 'noindex, nofollow')
  return c.html(html, share ? 200 : 404)
})
