import type { PublicEntry, PublicItinerary } from '../../shared/schema/shared-itinerary.js'
import { formatDayLabel } from '../../shared/time.js'
import { entryTimeText, entryTitle } from './share-rules.js'

/**
 * The itinerary PDF (spec 0025), as plain rules. Everything here is a pure function of the public
 * itinerary (`PublicItinerary`, the same preview the Share page draws), so nothing private can
 * reach the file and the PDF cannot disagree with the page (AC-7, AC-8).
 */

/** One piece of pdfmake content (a text line, a stack, columns or an image). Typed loosely on purpose. */
export type Content = Record<string, unknown>

/** The parts of the pdfmake document this app writes. `pdf.ts` hands it to the library. */
export interface PdfDocument {
  pageSize: 'A4'
  pageOrientation: 'portrait'
  pageMargins: [number, number, number, number]
  info: { title: string; creator: string; producer: string }
  defaultStyle: { font: PdfFont; fontSize: number; color: string }
  images?: Record<string, string>
  content: Content[]
  footer: (page: number, pages: number) => Content
}

/** The two bundled fonts. Latin carries English, Devanagari carries Hindi and the rupee sign. */
export type PdfFont = 'Latin' | 'Deva'

const ZERO_WIDTH_JOINERS = new Set([0x200c, 0x200d])

/** Which font draws this character, or null when neither has it (spec 0025, AC-11). */
export function fontFor(cp: number): PdfFont | null {
  // Devanagari letters and marks, danda signs, the rupee sign and the rupee abbreviation.
  if ((cp >= 0x0900 && cp <= 0x097f) || cp === 0x20b9 || cp === 0x20a8 || (cp >= 0xa8e0 && cp <= 0xa8ff)) return 'Deva'
  // The Latin subset: basic and Latin 1, some marks, general punctuation, and the euro sign.
  if (
    cp <= 0x00ff ||
    cp === 0x0131 ||
    cp === 0x0152 ||
    cp === 0x0153 ||
    (cp >= 0x2000 && cp <= 0x206f) ||
    cp === 0x20ac ||
    cp === 0x2122 ||
    cp === 0x2212
  )
    return 'Latin'
  return null
}

/** True when a character is one neither bundled font can draw. */
function undrawable(text: string): boolean {
  for (const ch of text) if (fontFor(ch.codePointAt(0)!) === null) return true
  return false
}

/**
 * The places in the preview that hold text the PDF cannot draw (Tamil, Arabic, emoji and so on), by name,
 * so the Share page can say so before the owner downloads (AC-11). Draws nothing and blocks nothing.
 */
export function undrawableText(preview: PublicItinerary): string[] {
  const found: string[] = []
  const note = (label: string, ...values: (string | undefined)[]) => {
    if (values.some((v) => v && undrawable(v)) && !found.includes(label)) found.push(label)
  }
  const { trip } = preview
  note('The trip name or places', trip.name, ...trip.destinations)
  if (trip.coverPhoto) note('The photo credit', trip.coverPhoto.credit.name)
  preview.days.forEach((d, i) => {
    note(`Day ${i + 1} title`, d.title)
    for (const e of d.entries) {
      note(
        entryTitle(e),
        entryTitle(e),
        e.kind === 'item' ? e.category : undefined,
        e.kind === 'item' ? e.placeName : undefined,
        e.kind === 'item' ? e.publicTip : undefined,
      )
    }
  })
  return found
}

export interface TextRun {
  text: string
  font?: PdfFont
}

/**
 * Splits text into runs by font. Only Devanagari characters use the Devanagari font, because it has no
 * comma or colon; everything else is Latin, and a character neither font has stays in a Latin run, where
 * it shows as a plain box. A joiner stays with the run before it so Hindi letters keep joining.
 */
export function textRuns(text: string): TextRun[] {
  const runs: TextRun[] = []
  let current: PdfFont = 'Latin'
  for (const ch of text) {
    const cp = ch.codePointAt(0)!
    const font: PdfFont = ZERO_WIDTH_JOINERS.has(cp) ? current : (fontFor(cp) ?? 'Latin')
    const last = runs[runs.length - 1]
    if (last && last.font === font) last.text += ch
    else runs.push({ text: ch, font })
    current = font
  }
  return runs
}

/** A line of text as pdfmake content, in the right font per run. Empty text gives no content. */
function line(text: string, style: Record<string, unknown> = {}): Content {
  return {
    ...style,
    text: textRuns(text).map((r) => (r.font === 'Latin' ? { text: r.text } : { text: r.text, font: r.font })),
  }
}

/** The file name for a trip's PDF: its name in plain letters and numbers, then `-itinerary.pdf`. */
export function pdfFileName(tripName: string): string {
  const slug = tripName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return `${slug || 'trip'}-itinerary.pdf`
}

const GREY = '#5b5f66'
const INK = '#16181c'

function metaLine(entry: PublicEntry): string {
  const time = entryTimeText(entry)
  const place = entry.kind === 'item' ? entry.placeName : undefined
  const category = entry.kind === 'item' ? entry.category : undefined
  return [time, category, place].filter(Boolean).join(' · ')
}

function entryBlock(entry: PublicEntry, currency: string | undefined, money: MoneyFormat): Content {
  const stack: Content[] = [line(entryTitle(entry), { fontSize: 11.5, bold: true, color: INK })]
  const meta = metaLine(entry)
  if (meta) stack.push(line(meta, { fontSize: 10.5, color: GREY }))
  if (entry.kind === 'item' && entry.publicTip)
    stack.push(line(entry.publicTip, { fontSize: 10.5, color: INK, margin: [0, 2, 0, 0] }))
  if (entry.kind === 'item' && entry.estimatedCost && currency) {
    stack.push(line(`About ${money(entry.estimatedCost, currency)}`, { fontSize: 10.5, color: GREY }))
  }
  // One entry never splits across two pages (AC-10).
  return { stack, unbreakable: true, margin: [0, 0, 0, 9] }
}

export type MoneyFormat = (amount: string, currency: string) => string

export interface PdfOptions {
  /** The day the file is made, in India time (YYYY-MM-DD). */
  madeOn: string
  /** The cover photo as a data URL, or leave out for a header with no picture. */
  coverDataUrl?: string
  /** How a rough cost reads; the app passes its own money formatter. */
  formatMoney?: MoneyFormat
}

const plainMoney: MoneyFormat = (amount, currency) => `${currency} ${amount}`

/** "Tue 4 Mar 2027 to Sun 9 Mar 2027". A file lasts, so the year is always there. */
function dateRange(startDay: string, endDay: string): string {
  const label = (d: string) => `${formatDayLabel(d)} ${d.slice(0, 4)}`
  return startDay === endDay ? label(startDay) : `${label(startDay)} to ${label(endDay)}`
}

/** "Sat 19 Dec 2026", the day a file was made. */
export function madeOnText(day: string): string {
  return `${formatDayLabel(day)} ${day.slice(0, 4)}`
}

/** The PDF document for a public itinerary: A4 portrait, one column, black on white (AC-5, AC-6, AC-10). */
export function buildPdfDocument(preview: PublicItinerary, opts: PdfOptions): PdfDocument {
  const money = opts.formatMoney ?? plainMoney
  const { trip, days, currency } = preview
  const content: Content[] = []

  if (opts.coverDataUrl) {
    content.push({ image: 'cover', width: 515, margin: [0, 0, 0, 2] })
    if (trip.coverPhoto) {
      const credit = trip.coverPhoto.credit
      const source = trip.coverPhoto.provider === 'unsplash' ? 'Unsplash' : 'Wikimedia Commons'
      content.push(
        line(`Photo: ${credit.name} on ${source}`, {
          fontSize: 9,
          color: GREY,
          link: credit.photoUrl,
          margin: [0, 0, 0, 10],
        }),
      )
    }
  }
  content.push(line(trip.name, { fontSize: 22, bold: true, color: INK, margin: [0, 0, 0, 3] }))
  content.push(
    line([dateRange(trip.startDay, trip.endDay), ...trip.destinations].join(' · '), {
      fontSize: 11,
      color: GREY,
      margin: [0, 0, 0, 16],
    }),
  )

  days.forEach((d, i) => {
    const heading: Content[] = [
      line(`Day ${i + 1} · ${formatDayLabel(d.day)}`, { fontSize: 10.5, bold: true, color: GREY }),
    ]
    if (d.title) heading.push(line(d.title, { fontSize: 14, bold: true, color: INK }))
    const blocks = d.entries.map((e) => entryBlock(e, currency, money))
    const first: Content =
      blocks[0] ?? line('Nothing planned yet.', { fontSize: 10.5, color: GREY, margin: [0, 0, 0, 9] })
    // The heading stays with the first entry, so a day never starts at the bottom of a page (AC-10).
    content.push({ stack: [{ stack: heading, margin: [0, 8, 0, 6] }, first], unbreakable: true })
    content.push(...blocks.slice(1))
  })

  return {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [40, 40, 40, 52],
    info: { title: `${trip.name} itinerary`, creator: 'Trip Album', producer: 'Trip Album' },
    defaultStyle: { font: 'Latin', fontSize: 10.5, color: INK },
    ...(opts.coverDataUrl ? { images: { cover: opts.coverDataUrl } } : {}),
    content,
    footer: (page: number, pages: number): Content => ({
      margin: [40, 18, 40, 0],
      columns: [
        { text: `Made with Trip Album · ${madeOnText(opts.madeOn)}`, fontSize: 9, color: GREY },
        { text: `Page ${page} of ${pages}`, fontSize: 9, color: GREY, alignment: 'right' },
      ],
    }),
  }
}
