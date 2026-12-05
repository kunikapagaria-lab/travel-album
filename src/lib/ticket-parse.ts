import type { BookingType } from '../../shared/schema/booking.js'

/**
 * Reads booking details out of a ticket's text with plain rules (spec 0019).
 * Pure: text in, whatever it is sure enough about out. Anything it can't find
 * is simply left out, and the person checks the form before saving.
 */

export interface TicketFields {
  type: BookingType
  title?: string
  reference?: string
  provider?: string
  startDay?: string
  startTime?: string
  endDay?: string
  endTime?: string
  fromName?: string
  toName?: string
  seat?: string
  price?: string
  details: Record<string, string>
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'

/** Airport codes seen on tickets from and to India, and big hubs. Unknown codes are kept as the code. */
const AIRPORTS: Record<string, string> = {
  DEL: 'Delhi', BOM: 'Mumbai', BLR: 'Bengaluru', HYD: 'Hyderabad', MAA: 'Chennai', CCU: 'Kolkata', COK: 'Kochi',
  GOI: 'Goa', GOX: 'Goa (Mopa)', PNQ: 'Pune', AMD: 'Ahmedabad', JAI: 'Jaipur', LKO: 'Lucknow', PAT: 'Patna',
  BBI: 'Bhubaneswar', TRV: 'Thiruvananthapuram', CCJ: 'Kozhikode', IXC: 'Chandigarh', SXR: 'Srinagar',
  IXL: 'Leh', KUU: 'Kullu', DHM: 'Dharamshala', GAU: 'Guwahati', IXB: 'Bagdogra', VNS: 'Varanasi',
  ATQ: 'Amritsar', IXZ: 'Port Blair', VTZ: 'Visakhapatnam', NAG: 'Nagpur', IDR: 'Indore', UDR: 'Udaipur',
  DXB: 'Dubai', AUH: 'Abu Dhabi', DOH: 'Doha', SIN: 'Singapore', BKK: 'Bangkok', HKT: 'Phuket', KUL: 'Kuala Lumpur',
  DPS: 'Bali', CMB: 'Colombo', MLE: 'Male', KTM: 'Kathmandu', HKG: 'Hong Kong', NRT: 'Tokyo Narita', HND: 'Tokyo Haneda',
  ICN: 'Seoul', LHR: 'London Heathrow', CDG: 'Paris', FRA: 'Frankfurt', AMS: 'Amsterdam', ZRH: 'Zurich', IST: 'Istanbul',
  JFK: 'New York JFK', SFO: 'San Francisco', KEF: 'Reykjavik', BUD: 'Budapest', IKA: 'Tehran',
}

const AIRLINES: Record<string, string> = {
  '6E': 'IndiGo', AI: 'Air India', IX: 'Air India Express', UK: 'Vistara', SG: 'SpiceJet', QP: 'Akasa Air',
  EK: 'Emirates', EY: 'Etihad', QR: 'Qatar Airways', SQ: 'Singapore Airlines', TG: 'Thai Airways',
  LH: 'Lufthansa', BA: 'British Airways', AF: 'Air France', KL: 'KLM', TK: 'Turkish Airlines', KE: 'Korean Air',
}

const PROVIDERS = [
  'MakeMyTrip', 'Goibibo', 'Cleartrip', 'ixigo', 'EaseMyTrip', 'Yatra', 'IRCTC', 'redBus', 'AbhiBus', 'Booking.com',
  'Agoda', 'Airbnb', 'Expedia', 'OYO', 'BookMyShow', 'Paytm', 'Zoomcar', 'IndiGo', 'Air India', 'SpiceJet', 'Akasa Air', 'Vistara',
]

const pad = (n: number) => String(n).padStart(2, '0')

function toDay(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y
  const date = new Date(Date.UTC(year, m - 1, d))
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || year < 2000 || year > 2100) return null
  return `${year}-${pad(m)}-${pad(d)}`
}

interface Found {
  value: string
  at: number
}

/** Every date in the text, in reading order. A date with no year takes `year`. */
export function findDates(text: string, year: number): Found[] {
  const out: Found[] = []
  const add = (value: string | null, at: number) => {
    if (value && !out.some((f) => Math.abs(f.at - at) < 3)) out.push({ value, at })
  }
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) add(toDay(+m[1]!, +m[2]!, +m[3]!), m.index)
  // 12 Dec 2026, 12-Dec-26, 12 Dec, 26, Sat 12 Dec
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MONTH}(?:[\\s,'\\-/.]*(20\\d{2}|\\d{2}(?![\\d:])))?`, 'gi'))) {
    add(toDay(m[3] ? +m[3] : year, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!), m.index)
  }
  // Dec 12, 2026
  for (const m of text.matchAll(new RegExp(`\\b${MONTH}[\\s\\-/.]+(\\d{1,2})(?:st|nd|rd|th)?,?[\\s]+(20\\d{2})\\b`, 'gi'))) {
    add(toDay(+m[3]!, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, +m[2]!), m.index)
  }
  // 12/12/2026, day first
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/g)) add(toDay(+m[3]!, +m[2]!, +m[1]!), m.index)
  return out.sort((a, b) => a.at - b.at)
}

/** Every clock time, as 24 hour "HH:MM". */
export function findTimes(text: string): Found[] {
  const out: Found[] = []
  for (const m of text.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(a\.?m\.?|p\.?m\.?|hrs?\b)?/gi)) {
    const mark = (m[3] ?? '').toLowerCase()
    // A dot only counts as a time with am, pm or hrs after it, so prices are not read as times.
    if (m[0].includes('.') && !m[0].includes(':') && !mark) continue
    let h = +m[1]!
    if (mark.startsWith('p') && h < 12) h += 12
    if (mark.startsWith('a') && h === 12) h = 0
    out.push({ value: `${pad(h)}:${m[2]}`, at: m.index })
  }
  return out
}

/** The first value after one of these words, else null. */
function after(text: string, words: RegExp, found: readonly Found[], reach = 160): string | undefined {
  for (const m of text.matchAll(words)) {
    const hit = found.find((f) => f.at >= m.index && f.at - m.index <= reach)
    if (hit) return hit.value
  }
  return undefined
}

function guessType(t: string): BookingType {
  const score = (re: RegExp) => (t.match(re) ?? []).length
  const scores: [BookingType, number][] = [
    ['train', score(/\b(irctc|train|coach|berth|railway|tatkal)\b/gi) * 2],
    ['bus', score(/\b(bus|redbus|abhibus|volvo|sleeper seater|boarding point|dropping point)\b/gi) * 2],
    ['hotel', score(/\b(hotel|resort|check[\s-]?in|check[\s-]?out|nights?|room|guests?|homestay|hostel)\b/gi)],
    ['car_rental', score(/\b(car rental|self drive|zoomcar|vehicle|drop[\s-]?off)\b/gi) * 2],
    ['event', score(/\b(venue|concert|festival|show|bookmyshow|admit|entry)\b/gi)],
    ['flight', score(/\b(flight|airline|airport|boarding pass|terminal|departure|aircraft|baggage)\b/gi) * 2],
  ]
  const best = scores.sort((a, b) => b[1] - a[1])[0]!
  return best[1] > 0 ? best[0] : 'other'
}

const clean = (s: string | undefined, max = 80) => {
  const v = s?.replace(/\s+/g, ' ').replace(/^[\s:.,-]+|[\s:.,-]+$/g, '')
  return v ? v.slice(0, max) : undefined
}

function findReference(t: string): string | undefined {
  const label = /\b(?:PNR|booking\s*(?:id|ref(?:erence)?|code|no|number)|confirmation\s*(?:no|number|code|id)?|reservation\s*(?:no|number|code|id)|ticket\s*(?:no|number|id)|order\s*id)\b(?:\s*(?:no|number))?[\s.:#-]*/gi
  for (const m of t.matchAll(label)) {
    const rest = t.slice(m.index + m[0].length, m.index + m[0].length + 60)
    for (const word of rest.split(/\s+/).slice(0, 4)) {
      const w = word.replace(/[^A-Za-z0-9-]/g, '')
      // A code has a digit, or is a block of capitals like a six letter airline PNR.
      if (w.length >= 5 && w.length <= 24 && (/\d/.test(w) || /^[A-Z]{6}$/.test(w)) && !/^\d{1,2}[A-Za-z]{3}\d{0,4}$/.test(w)) return w
    }
  }
  return undefined
}

function route(t: string): { from?: string; to?: string } {
  for (const m of t.matchAll(/\b([A-Z]{3})\b\s*(?:-|–|—|→|➔|>|\bto\b)\s*\b([A-Z]{3})\b/g)) {
    if (AIRPORTS[m[1]!] || AIRPORTS[m[2]!]) return { from: AIRPORTS[m[1]!] ?? m[1], to: AIRPORTS[m[2]!] ?? m[2] }
  }
  const from = clean(/\b(?:from|origin|boarding (?:at|from|point))\s*[:-]\s*([^\n|]{3,60})/i.exec(t)?.[1])
  const to = clean(/\b(?:to|destination|dropping point)\s*[:-]\s*([^\n|]{3,60})/i.exec(t)?.[1])
  if (from && to) return { from, to }
  // Two known airport codes anywhere, in reading order.
  const codes = [...t.matchAll(/\b[A-Z]{3}\b/g)].map((m) => m[0]).filter((c) => AIRPORTS[c])
  const unique = [...new Set(codes)]
  if (unique.length >= 2) return { from: AIRPORTS[unique[0]!], to: AIRPORTS[unique[1]!] }
  return { from, to }
}

/** Reads a ticket's text. `year` is used for dates printed without one. */
export function parseTicket(text: string, year: number): TicketFields {
  const t = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ')
  const type = guessType(t)
  const dates = findDates(t, year)
  const times = findTimes(t)
  const out: TicketFields = { type, details: {} }

  out.reference = findReference(t)
  out.provider = PROVIDERS.find((p) => t.toLowerCase().includes(p.toLowerCase()))

  const startWords = type === 'hotel' ? /check[\s-]?in/gi : /depart(?:s|ure|ing)?|date of journey|journey date|travel date|pick[\s-]?up|starts?\b/gi
  const endWords = type === 'hotel' ? /check[\s-]?out/gi : /arriv(?:es|al|ing)|drop[\s-]?off|dropping|ends?\b/gi
  out.startDay = after(t, startWords, dates) ?? dates[0]?.value
  out.startTime = after(t, startWords, times) ?? times[0]?.value
  const endDay = after(t, endWords, dates)
  const endTime = after(t, endWords, times) ?? (type === 'hotel' ? undefined : times.find((x) => x.value !== out.startTime)?.value)
  if (endDay && out.startDay && endDay > out.startDay) out.endDay = endDay
  else if (type === 'hotel') out.endDay = dates.find((d) => out.startDay && d.value > out.startDay)?.value
  if (endTime && out.startTime && (out.endDay || endTime > out.startTime)) out.endTime = endTime

  if (type === 'flight') {
    const m = /\b(6E|AI|IX|UK|SG|QP|EK|EY|QR|SQ|TG|LH|BA|AF|KL|TK|KE)[\s-]?(\d{2,4})\b/.exec(t)
    if (m) {
      out.details.flightNumber = `${m[1]} ${m[2]}`
      out.details.airline = AIRLINES[m[1]!]!
    }
    const terminal = /\bterminal\s*[:-]?\s*(T?\d[A-Z]?)\b/i.exec(t)?.[1]
    if (terminal) out.details.fromTerminal = terminal.toUpperCase()
    const gate = /\bgate\s*(?:no\.?)?\s*[:-]?\s*([A-Z]?\d{1,3}[A-Z]?)\b/i.exec(t)?.[1]
    if (gate) out.details.gate = gate.toUpperCase()
    const cabin = /\b(economy|premium economy|business class|first class)\b/i.exec(t)?.[1]
    if (cabin) out.details.cabinClass = cabin.replace(/\b\w/g, (c) => c.toUpperCase())
  }
  if (type === 'train') {
    const m = /\btrain\s*(?:no\.?|number)?(?:\s*\/\s*name)?\s*[:#-]*\s*(\d{4,5})\s*[/\s-]*([A-Z][A-Za-z .]{3,40})?/i.exec(t)
    if (m) {
      out.details.trainNumber = m[1]!
      const name = clean(m[2], 40)
      if (name) out.details.trainName = name
    }
    const coach = /\bcoach\s*[:-]?\s*([A-Z]{1,2}\d{1,2})\b/i.exec(t)?.[1]
    if (coach) out.details.coach = coach.toUpperCase()
    const cls = /\bclass\s*[:-]?\s*(1A|2A|3A|3E|SL|CC|EC|2S)\b/i.exec(t)?.[1]
    if (cls) out.details.travelClass = cls.toUpperCase()
  }
  if (type === 'bus') {
    const operator = clean(/\b(?:operator|travels)\s*[:-]\s*([^\n|]{3,50})/i.exec(t)?.[1], 50)
    if (operator) out.details.operator = operator
    const boarding = clean(/\bboarding point\s*[:-]?\s*([^\n|]{3,60})/i.exec(t)?.[1], 60)
    if (boarding) out.details.boardingPoint = boarding
  }

  if (type === 'hotel') {
    const name = clean(t.split('\n').find((l) => /\b(hotel|resort|inn|homestay|hostel|villa|suites)\b/i.test(l) && !/check|booking|voucher|confirm/i.test(l) && l.trim().length < 70))
    if (name) {
      out.fromName = name
      out.title = name
    }
    const guests = /\b(?:guests?|adults?)[ \t]*[:-]?[ \t]*(\d{1,2})\b|(?<![:\d])\b(\d{1,2})[ \t]+(?:guests?|adults?)\b/i.exec(t)
    if (guests) out.details.guests = (guests[1] ?? guests[2])!
    const room = clean(/\broom type\s*[:-]\s*([^\n|]{3,50})/i.exec(t)?.[1], 50)
    if (room) out.details.roomType = room
  } else if (type !== 'event') {
    const r = route(t)
    out.fromName = r.from
    out.toName = r.to
  } else {
    const venue = clean(/\bvenue\s*[:-]\s*([^\n|]{3,60})/i.exec(t)?.[1], 60)
    if (venue) out.details.venue = venue
  }

  const seat = /\b(?:seat|berth)\s*(?:no\.?|number)?\s*[:-]?\s*(\d{1,3}\s?[A-K]\b|[A-Z]?\d{1,3}\b)/i.exec(t)?.[1]
  if (seat) out.seat = seat.replace(/\s/g, '').toUpperCase()
  const price = /\b(?:grand total|total (?:amount|fare|price|paid)?|amount paid|total)\b[^\n\d₹]{0,25}(?:₹|INR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(t)?.[1]
  if (price) out.price = price.replace(/,/g, '')

  return out
}
