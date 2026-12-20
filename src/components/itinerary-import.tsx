import { useQuery } from '@tanstack/react-query'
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
import { parseItinerary, type ItineraryItem } from '@/lib/itinerary-parse'
import { itemsQuery, useCreateItem, useSetDayDetails } from '@/lib/items'
import { errorText } from '@/lib/trips'
import type { ItemView } from '../../shared/schema/item-api'
import type { TripView } from '../../shared/schema/trip-api'
import { formatDayLabel } from '../../shared/time'

/** Long itineraries run to many pages. */
const MAX_PAGES = 40

type Row = ItineraryItem & { id: string; have: boolean; on: boolean }

const sameItem = (a: { day: string; title: string }, b: { startDay: string | null; title: string }) =>
  a.day === b.startDay && a.title.trim().toLowerCase() === b.title.trim().toLowerCase()

/**
 * "Import itinerary" (spec 0020), an icon in the trip header beside your profile: pick the trip's itinerary (a PDF, photo or screenshot), it is read on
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
  return <ItineraryImport trip={trip} existing={items.data ?? []} />
}

function ItineraryImport({ trip, existing }: { trip: TripView; existing: readonly ItemView[] }) {
  const input = React.useRef<HTMLInputElement>(null)
  const create = useCreateItem(trip.id)
  const setDay = useSetDayDetails(trip.id)
  const [titles, setTitles] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)
  const [progress, setProgress] = React.useState<number | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [rows, setRows] = React.useState<Row[] | null>(null)
  const [skipped, setSkipped] = React.useState(0)
  const [adding, setAdding] = React.useState(false)
  // The button first explains what it reads, then the sheet opens the file picker (a bare picker looked like nothing happened).
  const [intro, setIntro] = React.useState(false)

  const read = async (file: File) => {
    setError(null)
    const check = checkPickedFile(file)
    if (!check.ok) return setError(check.error)
    setBusy(true)
    try {
      const { text } = await readDocument(file, { maxPages: MAX_PAGES, onProgress: setProgress })
      if (text.trim().length < 20) return setError("Couldn't read any text here. Try a clearer photo or screenshot.")
      const found = parseItinerary(text, trip)
      if (found.items.length === 0) {
        return setError(
          found.skipped > 0
            ? "Found plans, but none on this trip's days. Check the trip's dates."
            : 'Found no days in this PDF. It should have headings like "Day 1" or a date for each day.',
        )
      }
      setSkipped(found.skipped)
      setTitles(found.dayTitles)
      setIntro(false)
      setRows(
        found.items.map((it) => {
          const have = existing.some((e) => sameItem(it, e))
          return { ...it, id: uuidv7(), have, on: !have }
        }),
      )
    } catch {
      setError("Couldn't open this file. A PDF may be password protected or damaged.")
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const chosen = rows?.filter((r) => r.on) ?? []
  const add = async () => {
    setAdding(true)
    try {
      // One after another, so each day keeps the order of the PDF.
      for (const r of chosen) {
        await create.mutateAsync({
          id: r.id,
          title: r.title,
          startDay: r.day,
          ...(r.startTime ? { startTime: r.startTime } : {}),
          ...(r.endTime ? { endTime: r.endTime } : {}),
          ...(r.notes ? { notes: r.notes } : {}),
        })
      }
      // A day with no title yet takes the one the PDF gave it ("Pathankot to Dharamshala").
      for (const day of new Set(chosen.map((r) => r.day))) {
        const title = titles[day]
        if (title && !trip.days[day]?.title)
          await setDay.mutateAsync({ day, details: { title, note: trip.days[day]?.note ?? '' } })
      }
      toast(`Added ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} to the plan`)
      setRows(null)
    } catch (e) {
      toast(`Couldn't add everything. ${errorText(e)}`)
    } finally {
      setAdding(false)
    }
  }

  const days = [...new Set((rows ?? []).map((r) => r.day))]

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
        description="Turn a travel agent's PDF, or a photo or screenshot of a day by day plan, into plan items."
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
          <p>It works best when each day has a heading like "Day 1" or a date within this trip's dates.</p>
          <p>The file is read on this device and is not uploaded. You'll see what was found and choose what to add.</p>
          {error && <FormMessage>{error}</FormMessage>}
        </div>
      </ResponsiveSheet>

      <ResponsiveSheet
        open={rows !== null}
        onOpenChange={(o) => !o && !adding && setRows(null)}
        title="Add to the plan"
        description={`Found ${rows?.length ?? 0} ${rows?.length === 1 ? 'item' : 'items'}. Untick anything that is wrong; you can edit the rest in the plan.`}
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
            <section key={day} className="flex flex-col gap-1">
              <h3 className="text-label text-muted-foreground">{formatDayLabel(day)}</h3>
              {rows
                ?.filter((r) => r.day === day)
                .map((r) => (
                  <label key={r.id} className="flex items-start gap-3 border-b border-border py-2.5">
                    <Checkbox
                      checked={r.on}
                      onCheckedChange={(v) =>
                        setRows((all) => all && all.map((x) => (x.id === r.id ? { ...x, on: v === true } : x)))
                      }
                      className="mt-0.5"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body-sm">{r.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {r.startTime ? (r.endTime ? `${r.startTime} to ${r.endTime}` : r.startTime) : 'No time'}
                        {r.have ? ' · already in the plan' : ''}
                      </span>
                    </span>
                  </label>
                ))}
            </section>
          ))}
        </div>
      </ResponsiveSheet>
    </>
  )
}
