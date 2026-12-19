import { describe, expect, it } from 'vitest'
import {
  buildCaptionsTxt,
  buildIndexHtml,
  buildManifest,
  dayFolder,
  describePart,
  escapeHtml,
  exportLine,
  makeLinkLookup,
  partDays,
  partSummary,
  partZipName,
  photoFileName,
  planHeadline,
  planParts,
  safeName,
  textFileNames,
  topFolder,
  zipDate,
  type ExportPhoto,
} from '../src/lib/export-rules.js'

const MB = 1024 * 1024

function photo(id: string, over: Partial<ExportPhoto> = {}): ExportPhoto {
  return {
    id,
    day: '2026-03-12',
    sortKey: Number(id.replace(/\D/g, '')) || 1,
    favorite: false,
    takenAt: null,
    addedAt: '2026-12-01T10:00:00.000Z',
    caption: '',
    width: 1920,
    height: 2560,
    fileName: `IMG_${id}.HEIC`,
    itemId: null,
    bookingId: null,
    ...over,
  }
}

const meta = {
  tripId: 't1',
  tripName: 'Rome',
  startDay: '2026-03-10',
  endDay: '2026-03-20',
  exportedAt: '2026-12-02T10:15:00.000Z',
  coverPhotoId: null,
}

describe('names (AC-12)', () => {
  it('removes characters computers refuse and tidies spaces', () => {
    expect(safeName('Rome: "Summer" 2026?', 'x')).toBe('Rome Summer 2026')
    expect(safeName('  a   b  ', 'x')).toBe('a b')
    expect(safeName('trip...', 'x')).toBe('trip')
  })
  it('cuts long names and falls back when nothing is left', () => {
    expect(safeName('a'.repeat(100), 'x')).toHaveLength(60)
    expect(safeName('???', 'Trip album')).toBe('Trip album')
    expect(topFolder('')).toBe('Trip album')
  })
  it('avoids names Windows reserves', () => {
    expect(safeName('CON', 'x')).toBe('_CON')
  })
  it('numbers photos and keeps the original name with .jpg', () => {
    expect(photoFileName(3, 12, 'IMG_4821.HEIC')).toBe('003_IMG_4821.jpg')
    expect(photoFileName(1, 12, 'a/b:c.HEIC')).toBe('001_bc.jpg')
    expect(photoFileName(1, 12, '')).toBe('001_photo.jpg')
  })
  it('pads wider for a day with more than 999 photos', () => {
    expect(photoFileName(7, 1200, 'a.jpg')).toBe('0007_a.jpg')
  })
  it('names the day folder', () => {
    expect(dayFolder(3, '2026-03-12', 2)).toBe('Day 03 - 2026-03-12')
    expect(dayFolder(3, '2026-03-12', 3)).toBe('Day 003 - 2026-03-12')
  })
  it('names the zip and the text files by part', () => {
    expect(partZipName('Rome', 1, 1)).toBe('Rome album.zip')
    expect(partZipName('Rome', 2, 3)).toBe('Rome album part 2 of 3.zip')
    expect(textFileNames(1, 1).index).toBe('index.html')
    expect(textFileNames(2, 3)).toEqual({
      index: 'index part 2.html',
      captions: 'captions part 2.txt',
      manifest: 'manifest part 2.json',
    })
  })
})

describe('the plan (AC-4, AC-10, AC-11)', () => {
  const photos = [
    photo('1', { day: '2026-03-10' }),
    photo('2', { day: '2026-03-12' }),
    photo('3', { day: '2026-03-12' }),
    photo('4', { day: null }),
    photo('5', { day: '2026-04-01' }),
  ]

  it('makes one part for a small album, with day folders, true day numbers and other photos last', () => {
    const parts = planParts(photos, new Map(), '2026-03-10', '2026-03-20')
    expect(parts).toHaveLength(1)
    expect(parts[0]!.groups.map((g) => g.folder)).toEqual([
      'Day 01 - 2026-03-10',
      'Day 03 - 2026-03-12',
      'Other photos',
    ])
    expect(parts[0]!.groups[1]!.entries.map((e) => e.index)).toEqual([1, 2])
    expect(parts[0]!.groups[2]!.entries).toHaveLength(2)
    expect(parts[0]!.count).toBe(5)
  })

  it('gives an empty album no parts', () => {
    expect(planParts([], new Map(), '2026-03-10', '2026-03-20')).toEqual([])
  })

  it('keeps whole days together and fills parts in day order', () => {
    const day = (d: string, n: number, startId: number) =>
      Array.from({ length: n }, (_, i) => photo(String(startId + i), { day: d }))
    const all = [...day('2026-03-10', 3, 1), ...day('2026-03-11', 3, 10), ...day('2026-03-12', 3, 20)]
    const bytes = new Map(all.map((p) => [p.id, 100 * MB]))
    // Each day is about 300 MB. With a 700 MB limit days 1 and 2 fit together (600 MB), day 3 would pass it, so it starts a new part.
    const parts = planParts(all, bytes, '2026-03-10', '2026-03-20', 700 * MB)
    expect(parts.map((p) => p.groups.map((g) => g.number))).toEqual([[1, 2], [3]])
    expect(parts.every((p) => p.of === 2)).toBe(true)
  })

  it('splits a day bigger than the limit by photo order, keeping the folder and the numbering', () => {
    const big = Array.from({ length: 5 }, (_, i) => photo(String(i + 1), { day: '2026-03-10' }))
    const bytes = new Map(big.map((p) => [p.id, 200 * MB]))
    const parts = planParts(big, bytes, '2026-03-10', '2026-03-20', 500 * MB)
    expect(parts).toHaveLength(3)
    expect(parts.map((p) => p.groups[0]!.folder)).toEqual(Array(3).fill('Day 01 - 2026-03-10'))
    expect(parts.flatMap((p) => p.groups[0]!.entries.map((e) => e.index))).toEqual([1, 2, 3, 4, 5])
  })

  it('puts a single photo bigger than the limit in a part of its own', () => {
    const two = [photo('1'), photo('2')]
    const parts = planParts(
      two,
      new Map([
        ['1', 900 * MB],
        ['2', 1 * MB],
      ]),
      '2026-03-10',
      '2026-03-20',
      500 * MB,
    )
    expect(parts.map((p) => p.count)).toEqual([1, 1])
  })

  it('describes parts and the whole plan', () => {
    const parts = planParts(photos, new Map(photos.map((p) => [p.id, 2 * MB])), '2026-03-10', '2026-03-20')
    expect(partDays(parts[0]!)).toBe('Days 1 to 3 and other photos')
    expect(partSummary(parts[0]!)).toMatch(/^Days 1 to 3 and other photos, 5 photos, \d+ MB$/)
    expect(planHeadline(parts)).toMatch(/^5 photos, about \d+ MB, as 1 ZIP$/)
  })
})

describe('the three text files (AC-6 to AC-9)', () => {
  const nasty = '<script>alert(1)</script> & "quotes"\nsecond line'
  const photos = [
    photo('1', { day: '2026-03-12', caption: nasty, favorite: true, itemId: 'i1', takenAt: '2026-03-12T14:05:33' }),
    photo('2', { day: '2026-03-12', bookingId: 'b1' }),
    photo('3', { day: null, fileName: 'a b.heic', caption: 'No day' }),
  ]
  const plan = planParts(photos, new Map(), '2026-03-10', '2026-03-20')[0]!
  const lookup = makeLinkLookup(new Map([['i1', 'Louvre visit']]))
  const content = describePart(plan, meta, lookup)

  it('lists each photo by folder and path', () => {
    expect(content.groups.map((g) => g.photos.map((o) => o.path))).toEqual([
      ['Day 03 - 2026-03-12/001_IMG_1.jpg', 'Day 03 - 2026-03-12/002_IMG_2.jpg'],
      ['Other photos/001_a b.jpg'],
    ])
  })

  it('escapes album text in the page so a caption can never run as code', () => {
    const html = buildIndexHtml(content)
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot; second line')
    expect(html).toContain('Day 3, Thu 12 Mar')
    expect(html).toContain('Attached to: Louvre visit')
    expect(html).toContain('Favorite')
    expect(html).toContain('href="Day%2003%20-%202026-03-12/001_IMG_1.jpg"')
    expect(html).not.toMatch(/<script|http:\/\/|https:\/\//)
  })

  it('writes the captions file as plain text, one line per caption, without markup escapes', () => {
    const txt = buildCaptionsTxt(content)
    expect(txt).toContain(
      'Day 3, Thu 12 Mar\n001_IMG_1.jpg\n  Favorite\n  Attached to: Louvre visit\n  Caption: <script>alert(1)</script> & "quotes" second line',
    )
    expect(txt).toContain('Other photos (not on a trip day)\n001_a b.jpg\n  Caption: No day')
    expect(txt).not.toContain('Part ')
  })

  it('writes a manifest that is valid JSON with the link names only and null when unknown', () => {
    const m = JSON.parse(buildManifest(content))
    expect(m.format).toBe('trip-album-export')
    expect(m.version).toBe(1)
    expect(m.trip).toEqual({ id: 't1', name: 'Rome', startDay: '2026-03-10', endDay: '2026-03-20' })
    expect(m.part).toEqual({ number: 1, of: 1 })
    expect(m.photos).toHaveLength(3)
    expect(m.photos[0].link).toEqual({ kind: 'item', id: 'i1', name: 'Louvre visit' })
    expect(m.photos[1].link).toEqual({ kind: 'booking', id: 'b1', name: null })
    expect(m.photos[2].link).toBeNull()
    expect(m.photos[0].dayNumber).toBe(3)
    expect(m.photos[2].dayNumber).toBeNull()
    expect(m.photos[0].caption).toBe(nasty)
  })

  it('leaves out a link whose title is unknown from the page and the captions', () => {
    expect(buildCaptionsTxt(content)).not.toContain('b1')
    expect(buildIndexHtml(content)).not.toContain('Attached to: null')
  })

  it('leaves out photos that could not be read (AC-17)', () => {
    const c = describePart(plan, meta, lookup, new Set(['2']))
    expect(c.groups[0]!.photos.map((o) => o.photo.id)).toEqual(['1'])
    expect(JSON.parse(buildManifest(c)).photos.map((p: { id: string }) => p.id)).toEqual(['1', '3'])
    const none = describePart(plan, meta, lookup, new Set(['1', '2', '3']))
    expect(none.groups).toEqual([])
  })

  it('says which part it is when there are several', () => {
    const two = [photo('1'), photo('2')]
    const parts = planParts(
      two,
      new Map([
        ['1', 400 * MB],
        ['2', 400 * MB],
      ]),
      '2026-03-10',
      '2026-03-20',
      500 * MB,
    )
    const c = describePart(parts[1]!, meta, lookup)
    expect(buildCaptionsTxt(c)).toContain('Part 2 of 2')
    expect(buildIndexHtml(c)).toContain('Part 2 of 2')
    expect(JSON.parse(buildManifest(c)).part).toEqual({ number: 2, of: 2 })
  })

  it('escapes the usual five characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  })
})

describe('zip date (AC-5)', () => {
  it('uses the date taken as written, else when it was added', () => {
    const d = zipDate({ takenAt: '2026-03-12T14:05:33', addedAt: '2026-12-01T10:00:00.000Z' })
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 2, 12, 14, 5])
    expect(zipDate({ takenAt: null, addedAt: '2026-12-01T10:00:00.000Z' }).toISOString()).toBe(
      '2026-12-01T10:00:00.000Z',
    )
    expect(zipDate({ takenAt: 'nonsense', addedAt: '2026-12-01T10:00:00.000Z' }).toISOString()).toBe(
      '2026-12-01T10:00:00.000Z',
    )
  })
})

describe('last exported line (AC-16)', () => {
  const now = new Date(2026, 11, 20)
  it('says never when there is no export', () => {
    expect(exportLine(null, [], now)).toBe('Never exported')
    expect(exportLine(undefined, [], now)).toBe('Never exported')
  })
  it('names the day and counts photos added since', () => {
    const last = new Date(2026, 11, 3, 12).toISOString()
    const later = new Date(2026, 11, 4).toISOString()
    const earlier = new Date(2026, 11, 1).toISOString()
    expect(exportLine(last, [{ addedAt: earlier }], now)).toBe('Last exported 3 Dec')
    expect(exportLine(last, [{ addedAt: earlier }, { addedAt: later }], now)).toBe(
      'Last exported 3 Dec, 1 photo added since',
    )
    expect(exportLine(last, [{ addedAt: later }, { addedAt: later }], now)).toBe(
      'Last exported 3 Dec, 2 photos added since',
    )
  })
  it('adds the year when it is not this year', () => {
    expect(exportLine(new Date(2025, 11, 3, 12).toISOString(), [], now)).toBe('Last exported 3 Dec 2025')
  })
})
