import { formatDayLabel, istDayOf } from '../../shared/time.js'
import { dayHeading, formatBytes, groupSections, type RulePhoto } from './album-rules.js'

/**
 * The plain rules of the album export (spec 0017). Nothing here touches the
 * browser or the database: names, the part plan and the text of the three
 * files inside every ZIP are all computed from plain values, so every rule can
 * be tested alone. The runner in `album-export.ts` does the reading and zipping.
 */

/** A part holds at most about this many bytes of photos (AC-10). */
export const PART_LIMIT = 500 * 1024 * 1024
/** What the zip headers and the text files add for each photo, counted against the part limit (AC-10). */
export const PER_PHOTO_ALLOWANCE = 1024
export const OTHER_FOLDER = 'Other photos'
export const OTHER_HEADING = 'Other photos (not on a trip day)'
export const TRIP_FALLBACK = 'Trip album'

/** What the export needs to know about a photo; an `AlbumPhoto` fits. */
export interface ExportPhoto extends RulePhoto {
  takenAt: string | null
  addedAt: string
  caption: string
  width: number
  height: number
  fileName: string
  itemId: string | null
  bookingId: string | null
}

// ---- Names (AC-12) ----

// Control characters are exactly what must be removed from a file name.
// oxlint-disable-next-line no-control-regex
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]/g
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** A name that is safe on Windows, macOS and Linux: no forbidden characters, tidy spaces, cut to `max`, never ending in a dot or space. */
export function safeName(text: string, fallback: string, max = 60): string {
  let s = text.replace(UNSAFE, '').replace(/\s+/g, ' ').trim().slice(0, max).trim()
  s = s.replace(/[. ]+$/, '')
  if (!s) return fallback
  return RESERVED.test(s) ? `_${s}` : s
}

/** The folder every file of the ZIP sits in. */
export const topFolder = (tripName: string) => safeName(tripName, TRIP_FALLBACK)

/** `Day 03 - 2026-03-12`; the number is padded to `width` digits (AC-4). */
export function dayFolder(number: number, day: string, width: number): string {
  return `Day ${String(number).padStart(width, '0')} - ${day}`
}

/** `003_IMG_4821.jpg`: the place in the day, then the original name with `.jpg` (AC-5). */
export function photoFileName(index: number, total: number, fileName: string): string {
  const pad = Math.max(3, String(total).length)
  const plain = fileName.split(/[\\/]/).pop() ?? ''
  const base = plain.replace(/\.[^.]*$/, '')
  return `${String(index).padStart(pad, '0')}_${safeName(base, 'photo', 80)}.jpg`
}

/** Names of the three text files; with several parts each carries its part number (AC-11). */
export function textFileNames(part: number, of: number) {
  const tag = of > 1 ? ` part ${part}` : ''
  return { index: `index${tag}.html`, captions: `captions${tag}.txt`, manifest: `manifest${tag}.json` }
}

/** `Rome album.zip`, or `Rome album part 2 of 3.zip` (AC-11). */
export function partZipName(tripName: string, part: number, of: number): string {
  const top = topFolder(tripName)
  const base = top === TRIP_FALLBACK ? top : `${top} album`
  return of > 1 ? `${base} part ${part} of ${of}.zip` : `${base}.zip`
}

// ---- The plan (AC-4, AC-10) ----

export interface PlanEntry {
  photo: ExportPhoto
  /** 1 based place in the whole day, kept when a day is split across parts. */
  index: number
}

export interface PlanGroup {
  /** Null for "Other photos". */
  day: string | null
  number: number | null
  folder: string
  heading: string
  /** Photos on the whole day, which sets the width of the file numbers. */
  dayTotal: number
  entries: PlanEntry[]
}

export interface PlannedPart {
  number: number
  of: number
  groups: PlanGroup[]
  count: number
  /** Stored bytes of the photos plus the allowance, as counted against the limit. */
  bytes: number
}

/**
 * Splits the album into parts (AC-10). Days stay whole and in trip order with
 * "Other photos" last. A part may leave room unused to keep a day whole. A day
 * bigger than the limit is split by photo order and keeps its folder name.
 * `bytes` holds the stored size of each photo; a photo with no entry counts as 0.
 */
export function planParts(
  photos: readonly ExportPhoto[],
  bytes: ReadonlyMap<string, number>,
  startDay: string,
  endDay: string,
  limit = PART_LIMIT,
): PlannedPart[] {
  const sections = groupSections(photos, startDay, endDay)
  const width = sections.days.length > 99 ? 3 : 2
  const groups: PlanGroup[] = []
  for (const s of sections.days) {
    if (!s.photos.length) continue
    groups.push({
      day: s.day,
      number: s.number,
      folder: dayFolder(s.number, s.day, width),
      heading: dayHeading(s.number, s.day),
      dayTotal: s.photos.length,
      entries: s.photos.map((photo, i) => ({ photo, index: i + 1 })),
    })
  }
  if (sections.outside.length) {
    groups.push({
      day: null,
      number: null,
      folder: OTHER_FOLDER,
      heading: OTHER_HEADING,
      dayTotal: sections.outside.length,
      entries: sections.outside.map((photo, i) => ({ photo, index: i + 1 })),
    })
  }

  const cost = (e: PlanEntry) => (bytes.get(e.photo.id) ?? 0) + PER_PHOTO_ALLOWANCE
  const parts: Omit<PlannedPart, 'number' | 'of'>[] = []
  let cur: Omit<PlannedPart, 'number' | 'of'> = { groups: [], count: 0, bytes: 0 }
  const flush = () => {
    if (cur.count) parts.push(cur)
    cur = { groups: [], count: 0, bytes: 0 }
  }
  for (const g of groups) {
    const total = g.entries.reduce((n, e) => n + cost(e), 0)
    if (total <= limit && cur.count && cur.bytes + total > limit) flush()
    let piece: PlanGroup | null = null
    for (const e of g.entries) {
      const c = cost(e)
      if (cur.count && cur.bytes + c > limit) {
        flush()
        piece = null
      }
      if (!piece) {
        piece = { ...g, entries: [] }
        cur.groups.push(piece)
      }
      piece.entries.push(e)
      cur.bytes += c
      cur.count++
    }
  }
  flush()
  return parts.map((p, i) => ({ ...p, number: i + 1, of: parts.length }))
}

/** "Days 1 to 5", "Day 3", "Days 2 to 4 and other photos" or "Other photos" (AC-11). */
export function partDays(part: PlannedPart): string {
  const numbers = part.groups.flatMap((g) => (g.number === null ? [] : [g.number]))
  const other = part.groups.some((g) => g.day === null)
  if (!numbers.length) return OTHER_FOLDER
  const first = Math.min(...numbers)
  const last = Math.max(...numbers)
  const days = first === last ? `Day ${first}` : `Days ${first} to ${last}`
  return other ? `${days} and other photos` : days
}

/** "Days 1 to 5, 214 photos, 480 MB" (AC-11). */
export function partSummary(part: PlannedPart): string {
  return `${partDays(part)}, ${part.count} ${part.count === 1 ? 'photo' : 'photos'}, ${formatBytes(part.bytes)}`
}

/** What the sheet says before anything is built (AC-2): "38 photos, about 210 MB, as 1 ZIP". */
export function planHeadline(parts: readonly PlannedPart[]): string {
  const count = parts.reduce((n, p) => n + p.count, 0)
  const size = parts.reduce((n, p) => n + p.bytes, 0)
  return `${count} ${count === 1 ? 'photo' : 'photos'}, about ${formatBytes(size)}, as ${parts.length} ${parts.length === 1 ? 'ZIP' : 'ZIPs'}`
}

// ---- Links (AC-9) ----

export interface LinkInfo {
  kind: 'item' | 'booking'
  id: string
  /** Null when the title is not known (trip gone, data never saved). */
  name: string | null
}

/** Finds the attached item or booking of a photo and its title, only the title (AC-9). */
export function makeLinkLookup(titles: ReadonlyMap<string, string>) {
  return (p: Pick<ExportPhoto, 'itemId' | 'bookingId'>): LinkInfo | null => {
    if (p.itemId) return { kind: 'item', id: p.itemId, name: titles.get(p.itemId) ?? null }
    if (p.bookingId) return { kind: 'booking', id: p.bookingId, name: titles.get(p.bookingId) ?? null }
    return null
  }
}

// ---- The three text files (AC-6 to AC-8) ----

export interface OutPhoto {
  /** File name inside its folder. */
  file: string
  /** Path from the top folder, with `/` between parts. */
  path: string
  photo: ExportPhoto
  link: LinkInfo | null
}

export interface OutGroup {
  heading: string
  folder: string
  day: string | null
  number: number | null
  photos: OutPhoto[]
}

export interface PartContent {
  tripId: string
  tripName: string
  startDay: string
  endDay: string
  part: number
  of: number
  /** UTC ISO time of the export. */
  exportedAt: string
  coverPhotoId: string | null
  groups: OutGroup[]
}

/** The path of one photo inside the top folder. */
export const photoPath = (g: PlanGroup, e: PlanEntry) =>
  `${g.folder}/${photoFileName(e.index, g.dayTotal, e.photo.fileName)}`

/** Turns a part of the plan into what the text files list, leaving out photos that could not be read (AC-17). */
export function describePart(
  part: PlannedPart,
  meta: {
    tripId: string
    tripName: string
    startDay: string
    endDay: string
    exportedAt: string
    coverPhotoId: string | null
  },
  link: (p: ExportPhoto) => LinkInfo | null,
  skipped: ReadonlySet<string> = new Set(),
): PartContent {
  const groups: OutGroup[] = []
  for (const g of part.groups) {
    const photos = g.entries
      .filter((e) => !skipped.has(e.photo.id))
      .map((e) => {
        const path = photoPath(g, e)
        return { file: path.slice(g.folder.length + 1), path, photo: e.photo, link: link(e.photo) }
      })
    if (photos.length) groups.push({ heading: g.heading, folder: g.folder, day: g.day, number: g.number, photos })
  }
  return { ...meta, part: part.number, of: part.of, groups }
}

/** The moment a photo's file shows in a ZIP: the date taken as written, else when it was added (AC-5). */
export function zipDate(p: Pick<ExportPhoto, 'takenAt' | 'addedAt'>): Date {
  const taken = p.takenAt ? new Date(p.takenAt) : null
  if (taken && !Number.isNaN(taken.getTime())) return taken
  const added = new Date(p.addedAt)
  return Number.isNaN(added.getTime()) ? new Date(0) : added
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ').trim()
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

function dateRange(c: PartContent) {
  return `${formatDayLabel(c.startDay)} to ${formatDayLabel(c.endDay)}`
}

/** `captions.txt`: plain text grouped by day (AC-7). */
export function buildCaptionsTxt(c: PartContent): string {
  const lines = [c.tripName, dateRange(c)]
  if (c.of > 1) lines.push(`Part ${c.part} of ${c.of}`)
  lines.push(`Exported ${istDayOf(c.exportedAt)}`)
  for (const g of c.groups) {
    lines.push('', g.heading)
    for (const o of g.photos) {
      lines.push(o.file)
      if (o.photo.favorite) lines.push('  Favorite')
      if (o.link?.name) lines.push(`  Attached to: ${oneLine(o.link.name)}`)
      const caption = oneLine(o.photo.caption)
      if (caption) lines.push(`  Caption: ${caption}`)
    }
  }
  return `${lines.join('\n')}\n`
}

/** `manifest.json`: the machine readable record a later restore can read (AC-8). */
export function buildManifest(c: PartContent): string {
  const manifest = {
    format: 'trip-album-export',
    version: 1,
    exportedAt: c.exportedAt,
    trip: { id: c.tripId, name: c.tripName, startDay: c.startDay, endDay: c.endDay },
    part: { number: c.part, of: c.of },
    coverPhotoId: c.coverPhotoId,
    photos: c.groups.flatMap((g) =>
      g.photos.map((o) => ({
        path: o.path,
        id: o.photo.id,
        day: o.photo.day,
        dayNumber: g.number,
        takenAt: o.photo.takenAt,
        addedAt: o.photo.addedAt,
        caption: o.photo.caption,
        favorite: o.photo.favorite,
        width: o.photo.width,
        height: o.photo.height,
        sortKey: o.photo.sortKey,
        originalName: o.photo.fileName,
        link: o.link ? { kind: o.link.kind, id: o.link.id, name: o.link.name } : null,
      })),
    ),
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
}

const PAGE_STYLE = `
:root{color-scheme:light dark;--bg:#faf8f5;--fg:#1d1b19;--muted:#6b665f;--card:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#161412;--fg:#f3efe9;--muted:#a39d94;--card:#201d1a}}
body{margin:0;padding:16px;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}
main{max-width:1100px;margin:0 auto}
h1{font-size:1.6rem;margin:0 0 4px}
h2{font-size:1.15rem;margin:28px 0 10px}
.meta{color:var(--muted);margin:0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin:0;padding:0;list-style:none}
figure{margin:0;background:var(--card);border-radius:10px;overflow:hidden}
img{display:block;width:100%;aspect-ratio:1;object-fit:cover}
figcaption{padding:8px 10px;font-size:.875rem;overflow-wrap:anywhere}
.note{color:var(--muted)}
`

/** `index.html`: a page with no scripts and no outside links, one section per day (AC-6). Every piece of album text is escaped. */
export function buildIndexHtml(c: PartContent): string {
  const sections = c.groups
    .map((g) => {
      const figures = g.photos
        .map((o) => {
          const caption = oneLine(o.photo.caption)
          const alt = caption || `Photo from ${g.number ? `Day ${g.number}` : 'no trip day'}`
          const notes = [
            o.photo.favorite ? '<span class="note">Favorite</span>' : '',
            o.link?.name ? `<span class="note">Attached to: ${escapeHtml(oneLine(o.link.name))}</span>` : '',
            caption ? `<span>${escapeHtml(caption)}</span>` : '',
          ].filter(Boolean)
          const href = escapeHtml(encodePath(o.path))
          return `<li><figure><a href="${href}"><img src="${href}" alt="${escapeHtml(alt)}" loading="lazy"></a>${
            notes.length ? `<figcaption>${notes.join('<br>')}</figcaption>` : ''
          }</figure></li>`
        })
        .join('\n')
      return `<section>\n<h2>${escapeHtml(g.heading)}</h2>\n<ul class="grid">\n${figures}\n</ul>\n</section>`
    })
    .join('\n')
  const part = c.of > 1 ? ` · Part ${c.part} of ${c.of}` : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(c.tripName)}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
<h1>${escapeHtml(c.tripName)}</h1>
<p class="meta">${escapeHtml(dateRange(c))}${escapeHtml(part)}</p>
${sections}
</main>
</body>
</html>
`
}

// ---- Last exported (AC-15, AC-16) ----

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The sentence added to the storage line: "Never exported", or "Last exported 3 Dec, 12 photos added since". */
export function exportLine(
  lastExportedAt: string | null | undefined,
  photos: readonly Pick<ExportPhoto, 'addedAt'>[],
  now: Date = new Date(),
): string {
  const last = lastExportedAt ? new Date(lastExportedAt) : null
  if (!lastExportedAt || !last || Number.isNaN(last.getTime())) return 'Never exported'
  const year = last.getFullYear() === now.getFullYear() ? '' : ` ${last.getFullYear()}`
  const date = `${last.getDate()} ${MONTHS[last.getMonth()]}${year}`
  const since = photos.filter((p) => p.addedAt > lastExportedAt).length
  return since > 0
    ? `Last exported ${date}, ${since} ${since === 1 ? 'photo' : 'photos'} added since`
    : `Last exported ${date}`
}
