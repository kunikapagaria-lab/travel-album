import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { PublicShare } from '../shared/schema/shared-itinerary.js'
import { escapeHtml, headFor, sharePageHtml } from '../server/share/page-head.js'

const template = readFileSync('index.html', 'utf8')
const share = (name: string, withPhoto = true): PublicShare => ({
  publishedAt: '2026-12-19T06:00:00.000Z',
  snapshot: {
    trip: {
      name,
      destinations: ['Kochi', 'Munnar'],
      startDay: '2026-12-20',
      endDay: '2026-12-25',
      cover: 'ocean',
      ...(withPhoto
        ? {
            coverPhoto: {
              provider: 'unsplash' as const,
              photoId: 'p1',
              baseUrl: 'https://images.unsplash.com/photo-p1',
              color: '#336699',
              width: 4000,
              height: 3000,
              alt: null,
              place: 'Munnar',
              credit: { name: 'A', profileUrl: 'https://unsplash.com/@a', photoUrl: 'https://unsplash.com/photos/p1' },
            },
          }
        : {}),
    },
    days: [],
  },
})

describe('the shared page head (spec 0024, AC-14, AC-15)', () => {
  it('escapes every character that could break out of a tag', () => {
    expect(escapeHtml(`"><script>alert('x')</script>&`)).toBe(
      '&quot;&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;&amp;',
    )
  })

  it('writes the trip name, dates, destinations and cover picture into the head', () => {
    const html = sharePageHtml(template, headFor(share('Kerala with friends')), 'https://x.app/s/abc')
    expect(html).toContain('<title>Kerala with friends</title>')
    expect(html).toContain('property="og:title" content="Kerala with friends"')
    expect(html).toContain('Kochi, Munnar')
    expect(html).toContain('property="og:image" content="https://images.unsplash.com/photo-p1?')
    expect(html).toContain('name="twitter:card" content="summary_large_image"')
    expect(html).toContain('property="og:url" content="https://x.app/s/abc"')
  })

  it('asks search engines not to index the page', () => {
    expect(sharePageHtml(template, headFor(share('Trip')), 'https://x.app/s/abc')).toContain(
      '<meta name="robots" content="noindex, nofollow" />',
    )
  })

  it('has no picture tag and a small card when the trip has no place photo', () => {
    const html = sharePageHtml(template, headFor(share('Trip', false)), 'https://x.app/s/abc')
    expect(html).not.toContain('og:image')
    expect(html).toContain('name="twitter:card" content="summary"')
  })

  it('gives an address that is not shared the app words and no trip details', () => {
    const html = sharePageHtml(template, headFor(null), 'https://x.app/s/nope')
    expect(html).toContain('<title>Trip Album</title>')
    expect(html).toContain('property="og:title" content="Trip Album"')
    expect(html).not.toContain('og:image')
  })

  it('a trip name cannot inject markup into the head', () => {
    const html = sharePageHtml(template, headFor(share(`"><script>alert(1)</script>`)), 'https://x.app/s/abc')
    expect(html).not.toContain('<script>alert(1)')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('leaves the rest of the app page alone', () => {
    const html = sharePageHtml(template, headFor(share('Trip')), 'https://x.app/s/abc')
    expect(html).toContain('<meta charset="UTF-8" />')
    expect(html).toContain('<div id="root">')
    expect(html.match(/<\/head>/g)).toHaveLength(1)
  })
})
