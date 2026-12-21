import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { ON_COVER_CONTROL } from '@/components/hero'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from '@/components/ui/sonner'
import { checkPickedFile } from '@/lib/file-rules'
import { readDocument } from '@/lib/read-document'
import { ApiRequestError } from '@/lib/api'
import { useOnline } from '@/lib/hooks'
import { bookingsQuery, typeConfig, useCreateBooking } from '@/lib/bookings'
import { contactsQuery, useCreateContact } from '@/lib/contacts'
import { readItineraryText } from '@/lib/itinerary-read'
import {
  buildRows,
  bookingInput,
  chunks,
  packingBySection,
  type Existing,
  type ImportRow,
} from '@/lib/itinerary-import-rules'
import { itemsQuery, useCreateItem, useSetDayDetails } from '@/lib/items'
import { formatMoney, saveBudget } from '@/lib/money'
import { packingQuery, useBulkPacking } from '@/lib/packing'
import { todosQuery, useBulkTodos } from '@/lib/todos'
import { errorText } from '@/lib/trips'
import { redactItineraryText } from '../../shared/itinerary-read'
import { mapsSearchHref } from '../../shared/place'
import { MAX_PASTE_ITEMS } from '../../shared/schema/packing-api'
import type { TripView } from '../../shared/schema/trip-api'
import { formatDayLabel } from '../../shared/time'

/** Long itineraries run to many pages. */
const MAX_PAGES = 40

const mapsLink = (place: string, destination?: string) =>
  mapsSearchHref(
    destination && !place.toLowerCase().includes(destination.toLowerCase()) ? `${place}, ${destination}` : place,
  )

/** "Added 12 plan items, 3 bookings and 2 contacts". */
function summary(done: { plan: number; bookings: number; contacts: number; budget: number; prep: number }) {
  const parts = [
    done.plan && `${done.plan} plan ${done.plan === 1 ? 'item' : 'items'}`,
    done.bookings && `${done.bookings} ${done.bookings === 1 ? 'booking' : 'bookings'}`,
    done.contacts && `${done.contacts} ${done.contacts === 1 ? 'contact' : 'contacts'}`,
    done.budget && 'the budget',
    done.prep && `${done.prep} prep ${done.prep === 1 ? 'item' : 'items'}`,
  ].filter(Boolean) as string[]
  if (parts.length === 0) return 'Nothing added'
  return `Added ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}`
}

/**
 * "Import itinerary" (spec 0020, read by Gemini since spec 0026), an icon in the trip header beside your profile: pick the trip's itinerary (a PDF, photo or screenshot), it is read on
 * this device, and the items it finds are listed by day to tick before they
 * are added to the plan. Items already in the plan start unticked.
 */
/** The header icon itself. The trips carousel draws the same one (inert) while a trip opens, so the two can never differ. */
export function ImportIcon(
  props: Omit<React.ComponentProps<typeof Button>, 'size' | 'variant' | 'className' | 'children'>,
) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label="Import itinerary"
      title="Import itinerary"
      className={ON_COVER_CONTROL}
      {...props}
    >
      <FileText strokeWidth={1.5} aria-hidden />
    </Button>
  )
}

export function ItineraryImportButton({ trip }: { trip: TripView }) {
  const items = useQuery(itemsQuery(trip.id))
  const bookings = useQuery(bookingsQuery(trip.id))
  const contacts = useQuery(contactsQuery(trip.id))
  const todos = useQuery(todosQuery(trip.id))
  const packing = useQuery(packingQuery(trip.id))
  const existing: Existing = {
    items: items.data ?? [],
    bookings: bookings.data ?? [],
    contacts: contacts.data ?? [],
    todos: todos.data ?? [],
    packing: packing.data ?? [],
    budgetTotal: trip.budget?.total,
  }
  return <ItineraryImport trip={trip} existing={existing} />
}

function ItineraryImport({ trip, existing }: { trip: TripView; existing: Existing }) {
  const input = React.useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  const create = useCreateItem(trip.id)
  const setDay = useSetDayDetails(trip.id)
  const createBooking = useCreateBooking(trip.id)
  const createContact = useCreateContact(trip.id)
  const bulkTodos = useBulkTodos(trip.id)
  const bulkPacking = useBulkPacking(trip.id)
  const [titles, setTitles] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const [progress, setProgress] = React.useState<number | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [rows, setRows] = React.useState<ImportRow[] | null>(null)
  const [skipped, setSkipped] = React.useState(0)
  const [adding, setAdding] = React.useState(false)
  // The button first explains what it reads, then the sheet opens the file picker (a bare picker looked like nothing happened).
  const [intro, setIntro] = React.useState(false)

  const online = useOnline()

  const read = async (file: File) => {
    setError(null)
    const check = checkPickedFile(file)
    if (!check.ok) return setError(check.error)
    if (!online) return setError('Reading an itinerary needs an internet connection. Try again when you are online.')
    setBusy(true)
    try {
      // The text is read on this device; only the text, with personal and payment lines removed, goes to Gemini.
      let text: string
      try {
        text = (await readDocument(file, { maxPages: MAX_PAGES, onProgress: setProgress })).text
      } catch {
        return setError("Couldn't open this file. A PDF may be password protected or damaged.")
      }
      if (text.trim().length < 20) return setError("Couldn't read any text here. Try a clearer photo or screenshot.")
      setProgress(null)
      const found = await readItineraryText({
        text: redactItineraryText(text),
        startDay: trip.startDay,
        endDay: trip.endDay,
      })
      const empty =
        found.items.length +
          found.bookings.length +
          found.contacts.length +
          found.todos.length +
          found.packing.length ===
        0
      if (empty) {
        return setError(
          found.skipped > 0
            ? "Found plans, but none on this trip's days. Check the trip's dates."
            : "Couldn't find a plan, bookings or contacts in this file.",
        )
      }
      setSkipped(found.skipped)
      setTitles(found.dayTitles)
      setIntro(false)
      setRows(buildRows(found, existing, { isOwner: trip.myRole === 'owner', newId: uuidv7 }))
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : "Couldn't read this itinerary. Try again.")
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const chosen = rows?.filter((r) => r.on) ?? []
  const place = (name: string) => mapsLink(name, trip.destinations[0])
  const add = async () => {
    setAdding(true)
    const done = { plan: 0, bookings: 0, contacts: 0, budget: 0, prep: 0 }
    try {
      // Bookings first, so a contact can be linked to the booking it belongs to.
      const bookingIds = new Map<string, string>()
      for (const r of chosen) {
        if (r.kind !== 'booking') continue
        await createBooking.mutateAsync(bookingInput(r.id, r.booking, place))
        bookingIds.set(r.booking.title.toLowerCase(), r.id)
        done.bookings++
      }
      for (const r of chosen) {
        if (r.kind !== 'contact') continue
        const bookingId = r.contact.bookingTitle ? bookingIds.get(r.contact.bookingTitle.toLowerCase()) : undefined
        await createContact.mutateAsync({
          id: r.id,
          name: r.contact.name,
          role: r.contact.role,
          phone: r.contact.phone,
          hasWhatsApp: false,
          notes: r.contact.notes,
          link: bookingId ? { kind: 'booking', id: bookingId } : null,
        })
        done.contacts++
      }
      // Plan items one after another, so each day keeps the order of the PDF.
      const planRows = chosen.filter((r) => r.kind === 'item')
      for (const r of planRows) {
        const it = r.item
        await create.mutateAsync({
          id: r.id,
          title: it.title,
          startDay: it.day,
          ...(it.startTime ? { startTime: it.startTime } : {}),
          ...(it.endTime ? { endTime: it.endTime } : {}),
          ...(it.notes ? { notes: it.notes } : {}),
          // A Google Maps search for the place, with the trip's first destination so "Fort Aguada" finds the right one.
          ...(it.place ? { place: { name: it.place, mapsUrl: place(it.place) } } : {}),
        })
        done.plan++
      }
      // A day with no title yet takes the one the PDF gave it ("Pathankot to Dharamshala").
      for (const day of new Set(planRows.map((r) => r.item.day))) {
        const title = titles[day]
        if (title && !trip.days[day]?.title)
          await setDay.mutateAsync({ day, details: { title, note: trip.days[day]?.note ?? '' } })
      }
      const budget = chosen.find((r) => r.kind === 'budget')
      if (budget) {
        await saveBudget(queryClient, trip.id, { total: budget.total, byCategory: trip.budget?.byCategory ?? {} })
        done.budget = 1
      }
      const todos = chosen.filter((r) => r.kind === 'todo')
      for (const part of chunks(todos, MAX_PASTE_ITEMS)) {
        await bulkTodos.mutateAsync({ list: 'shared', items: part.map((r) => ({ id: r.id, text: r.text })) })
        done.prep += part.length
      }
      const packing = chosen.filter((r) => r.kind === 'packing')
      for (const group of packingBySection(packing)) {
        const ids = packing.filter((r) => r.section === group.section)
        for (const part of chunks(ids, MAX_PASTE_ITEMS)) {
          await bulkPacking.mutateAsync({
            list: 'shared',
            section: group.section,
            items: part.map((r) => ({ id: r.id, text: r.text })),
          })
          done.prep += part.length
        }
      }
      toast(summary(done))
      setRows(null)
    } catch (e) {
      toast(
        `Couldn't add everything${summary(done) !== 'Nothing added' ? ` (${summary(done).toLowerCase()})` : ''}. ${errorText(e)}`,
      )
    } finally {
      setAdding(false)
    }
  }

  const days = [...new Set((rows ?? []).flatMap((r) => (r.kind === 'item' ? [r.item.day] : [])))]
  const toggle = (id: string, on: boolean) => setRows((all) => all && all.map((x) => (x.id === id ? { ...x, on } : x)))

  return (
    <>
      <div className="contents">
        <ImportIcon
          onClick={() => {
            setError(null)
            setIntro(true)
          }}
        />
        <input
          ref={input}
          type="file"
          accept="application/pdf,image/*,.pdf"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
      </div>

      <ResponsiveSheet
        open={intro}
        onOpenChange={(o) => !busy && setIntro(o)}
        title="Import an itinerary"
        description="Fill this trip from a travel agent's PDF, or a photo or screenshot of the plan."
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setIntro(false)}>
              Cancel
            </Button>
            <Button
              loading={busy}
              busyLabel={progress !== null ? `Reading… ${Math.round(progress * 100)}%` : 'Reading…'}
              onClick={() => input.current?.click()}
            >
              <FileText aria-hidden />
              Choose a file
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-body-sm text-muted-foreground">
          <p>
            The text is read on this device, then sent to Google's Gemini. It fills the plan, tickets (hotels and
            transport), contacts, the budget and the prep lists from what the file says. Your name, bank and UPI lines,
            the booking ID and who is travelling are removed first, and the file itself is never uploaded. Phone numbers
            and prices in the file are sent, since they fill Contacts and Money. It needs internet, and you can read a
            few itineraries a day.
          </p>
          <p>You'll see everything that was found, by page, and choose what to add.</p>
          {error && <FormMessage>{error}</FormMessage>}
        </div>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={rows !== null}
        onOpenChange={(o) => !o && !adding && setRows(null)}
        title="Add to the trip"
        description={`Found ${rows?.length ?? 0} ${rows?.length === 1 ? 'thing' : 'things'}. Each goes to its own page. Untick anything that is wrong; what the trip already has starts unticked.`}
        footer={
          <>
            <Button variant="ghost" disabled={adding} onClick={() => setRows(null)}>
              Cancel
            </Button>
            <Button loading={adding} disabled={chosen.length === 0} onClick={() => void add()}>
              Add {chosen.length}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          {skipped > 0 && (
            <p className="text-body-sm text-muted-foreground">
              {skipped} {skipped === 1 ? 'line' : 'lines'} left out because they are on days outside this trip.
            </p>
          )}
          {days.map((day) => (
            <Section key={day} title={`Plan · ${formatDayLabel(day)}`}>
              {rows
                ?.filter((r) => r.kind === 'item' && r.item.day === day)
                .map((r) => (
                  <ReviewRow key={r.id} row={r} onChange={toggle} {...describe(r, trip.currency)} />
                ))}
            </Section>
          ))}
          {SECTIONS.map(({ kind, title }) => {
            const list = rows?.filter((r) => r.kind === kind) ?? []
            return list.length === 0 ? null : (
              <Section key={kind} title={title}>
                {list.map((r) => (
                  <ReviewRow key={r.id} row={r} onChange={toggle} {...describe(r, trip.currency)} />
                ))}
              </Section>
            )
          })}
        </div>
      </ResponsiveSheet>
    </>
  )
}

const SECTIONS = [
  { kind: 'booking', title: 'Tickets' },
  { kind: 'contact', title: 'Contacts' },
  { kind: 'budget', title: 'Money' },
  { kind: 'todo', title: 'Prep · To do' },
  { kind: 'packing', title: 'Prep · Packing' },
] as const

const ROLE_LABEL: Record<string, string> = {
  driver: 'Driver',
  hotel: 'Hotel',
  guide: 'Guide',
  emergency: 'Emergency',
  other: 'Contact',
}

/** The two lines a row shows: what it is, and the detail under it. */
function describe(row: ImportRow, currency: string): { title: string; detail: string } {
  const note = row.have ? ' · already in the trip' : ''
  switch (row.kind) {
    case 'item': {
      const i = row.item
      const time = i.startTime ? (i.endTime ? `${i.startTime} to ${i.endTime}` : i.startTime) : 'No time'
      return { title: i.title, detail: `${time}${i.place ? ` · Map: ${i.place}` : ''}${note}` }
    }
    case 'booking': {
      const b = row.booking
      const dates = b.endDay
        ? `${formatDayLabel(b.startDay)} to ${formatDayLabel(b.endDay)}`
        : formatDayLabel(b.startDay)
      const where = b.place ?? [b.from, b.to].filter(Boolean).join(' to ')
      return {
        title: b.title,
        detail:
          [typeConfig(b.type).label, dates, where, b.price && formatMoney(b.price, currency)]
            .filter(Boolean)
            .join(' · ') + note,
      }
    }
    case 'contact':
      return {
        title: row.contact.name,
        detail: `${ROLE_LABEL[row.contact.role] ?? 'Contact'} · ${row.contact.phone}${note}`,
      }
    case 'budget':
      return { title: `Trip budget ${formatMoney(row.total, currency)}`, detail: `The total for the trip${note}` }
    case 'todo':
      return { title: row.text, detail: `To do${note}` }
    case 'packing':
      return { title: row.text, detail: `Pack${row.section ? ` · ${row.section}` : ''}${note}` }
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-label text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

function ReviewRow({
  row,
  title,
  detail,
  onChange,
}: {
  row: ImportRow
  title: string
  detail: string
  onChange: (id: string, on: boolean) => void
}) {
  return (
    <label className="flex items-start gap-3 border-b border-border py-2.5">
      <Checkbox checked={row.on} onCheckedChange={(v) => onChange(row.id, v === true)} className="mt-0.5" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-sm">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  )
}
