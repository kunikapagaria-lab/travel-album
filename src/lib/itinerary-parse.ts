import { findDates } from './ticket-parse.js'

/**
 * Reads a whole-trip itinerary out of a PDF's text with plain rules (spec 0020).
 * Pure: lines in, plan items out. A line that starts "Day 3" or holds a date
 * opens that day; the lines under it are its items, with a time when they start
 * with one. Anything unsure is left for the person to untick in the review.
 */

export interface TripSpan {
  startDay: string
  endDay: string
}

export interface ItineraryItem {
  day: string
  startTime: string | null
  endTime: string | null
  title: string
  notes: string
}

export interface ItineraryResult {
  items: ItineraryItem[]
  /** Lines under a day that is not in the trip. */
  skipped: number
}

const MAX_TITLE = 120
const pad = (n: number) => String(n).padStart(2, '0')

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const TIME = String.raw`(?:[01]?\d|2[0-3])(?:[:.][0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?|hrs?)?`
const LEADING = new RegExp(String.raw`^(${TIME})(?:\s*(?:-|–|—|to|till|until)\s*(${TIME}))?\s*[:\-–—|]?\s+(.+)$`, 'i')
const AT = new RegExp(String.raw`\b(?:at|@)\s*(${TIME})(?=\s|$|[,.;)])`, 'i')

/** "9 am", "09:30", "2.15 pm", "1400 hrs" as "HH:MM"; null if it is not a time. */
export function clockOf(text: string, ampmFrom?: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?|hrs?)?$/i.exec(text.trim())
  if (!m) return null
  let h = +m[1]!
  const min = m[2] ?? '00'
  const mark = (m[3] ?? ampmFrom ?? '').toLowerCase()
  if (mark.startsWith('p') && h < 12) h += 12
  if (mark.startsWith('a') && h === 12) h = 0
  if (h > 23) return null
  // A bare number with no colon, no am or pm is a quantity ("3 nights"), not a time.
  if (!m[3] && !/[:.]/.test(text) && m[2] === undefined) return null
  return `${pad(h)}:${min}`
}

const mark = (t: string) => /(a\.?m\.?|p\.?m\.?)\s*$/i.exec(t)?.[1]

const BULLET = /^[\s•●▪◦·*›>→✓✔☐□▢\-–—]+/
const NOISE = [
  /^page\s*\d+(\s*(of|\/)\s*\d+)?$/i,
  /^\d+\s*(of|\/)\s*\d+$/,
  /^(https?:\/\/|www\.)\S+$/i,
  /^[\w.+-]+@[\w-]+\.[\w.]+$/,
  /^(morning|afternoon|evening|night|breakfast|lunch|dinner)\s*:?$/i,
  /^(inclusions?|exclusions?|notes?|terms.*|itinerary|day[- ]wise itinerary|overview)\s*:?$/i,
]

/** The year a date with no year should take: the trip's own, or the next if the trip crosses New Year. */
function inTrip(day: string, trip: TripSpan) {
  return day >= trip.startDay && day <= trip.endDay
}

/** Opens a day if the line is a day heading. Returns the day (or null for a day outside the trip) and what is left on the line. */
function heading(line: string, trip: TripSpan): { day: string | null; rest: string } | null {
  const num = /^(?:day|d)\s*[-:.#]?\s*(\d{1,2})\b\s*[:\-–—|.)]*\s*(.*)$/i.exec(line)
  const years = [+trip.startDay.slice(0, 4), +trip.endDay.slice(0, 4)]
  let dated: { day: string; rest: string } | null = null
  const shortLine = line.length <= 60
  if (shortLine || num) {
    for (const year of new Set(years)) {
      const found = findDates(line, year).find((f) => inTrip(f.value, trip))
      if (found) {
        // The date text is cut out so what is left can be the day's title, which we do not need.
        dated = { day: found.value, rest: '' }
        break
      }
    }
  }
  if (num && +num[1]! >= 1) {
    const n = +num[1]!
    const day = dated?.day ?? addDays(trip.startDay, n - 1)
    return { day: inTrip(day, trip) ? day : null, rest: '' }
  }
  // A line that is only a date (with maybe a weekday) opens that day. A date inside a longer sentence does not.
  if (dated) {
    const stripped = line
      .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, '')
      .replace(/\b\d{1,2}(st|nd|rd|th)?\b/gi, '')
      .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi, '')
      .replace(/\b20\d{2}\b/g, '')
      .replace(/[\s,.\-–—/|:]+/g, '')
    if (stripped.length <= 12) return dated
  }
  return null
}

export function parseItinerary(text: string, trip: TripSpan): ItineraryResult {
  const items: ItineraryItem[] = []
  let skipped = 0
  let current: string | null | undefined // undefined: no day named yet; null: a day outside the trip
  let last: ItineraryItem | null = null

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(BULLET, '').replace(/\s+/g, ' ').trim()
    if (line.length < 3 || NOISE.some((r) => r.test(line))) continue

    const head = heading(line, trip)
    if (head) {
      current = head.day
      last = null
      continue
    }

    let startTime: string | null = null
    let endTime: string | null = null
    let title = line
    const lead = LEADING.exec(line)
    if (lead) {
      const start = clockOf(lead[1]!, mark(lead[2] ?? ''))
      if (start) {
        startTime = start
        const end = lead[2] ? clockOf(lead[2], mark(lead[1]!)) : null
        endTime = end && end > start ? end : null
        title = lead[3]!
      }
    }
    if (!startTime) {
      const at = AT.exec(line)
      const t = at ? clockOf(at[1]!) : null
      if (t && at && /\d[:.]\d|am|pm|hr/i.test(at[1]!)) {
        startTime = t
        title = line.replace(at[0], '').replace(/\s+([,.;])/g, '$1').replace(/\s+/g, ' ').trim()
      }
    }
    title = title.replace(/^[:\-–—|\s]+/, '').replace(/^(morning|afternoon|evening|night)\s*[:\-–—]\s*/i, '').trim()
    if (title.length < 2) continue

    // Before the first day is a title or intro, nothing to report; under a day outside the trip is.
    if (current === undefined) continue
    if (current === null) {
      skipped++
      continue
    }

    // A line that carries on the one before (lower case start, no time) joins it as a note.
    if (last && last.day === current && !startTime && /^[a-z(]/.test(title)) {
      last.notes = last.notes ? `${last.notes} ${title}` : title
      continue
    }
    const long = title.length > MAX_TITLE
    last = {
      day: current,
      startTime,
      endTime,
      title: long ? `${title.slice(0, MAX_TITLE - 1).trimEnd()}…` : title,
      notes: long ? title : '',
    }
    items.push(last)
  }
  return { items, skipped }
}
