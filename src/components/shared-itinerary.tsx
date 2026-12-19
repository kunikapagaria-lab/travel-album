import { formatMoney } from '@/lib/money'
import { entryTitle } from '@/lib/share-rules'
import type { PublicEntry, PublicItinerary } from '../../shared/schema/shared-itinerary'
import { formatDayLabel, formatTimeIst } from '../../shared/time'

/**
 * The days of a shared itinerary (spec 0024). The public page and the owner's
 * preview both draw it, so what you preview is exactly what visitors see.
 */
export function SharedDays({ days, currency }: { days: PublicItinerary['days']; currency?: string }) {
  return (
    <>
      {days.map((d, i) => (
        <DaySection key={d.day} index={i} day={d} currency={currency} />
      ))}
    </>
  )
}

function DaySection({ index, day, currency }: { index: number; day: PublicItinerary['days'][number]; currency?: string }) {
  return (
    <section aria-labelledby={`day-${day.day}`} className="flex flex-col gap-3">
      <h2 id={`day-${day.day}`} className="flex flex-col px-1">
        <span className="text-label text-muted-foreground">
          Day {index + 1} · {formatDayLabel(day.day)}
        </span>
        {day.title && <span className="text-display-sm">{day.title}</span>}
      </h2>
      {day.entries.length === 0 ? (
        <p className="px-1 text-body text-muted-foreground">Nothing planned yet.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
          {day.entries.map((e, i) => (
            <Entry key={i} entry={e} currency={currency} />
          ))}
        </ul>
      )}
    </section>
  )
}

function timeText(e: PublicEntry): string | null {
  if (!e.startAt) return null
  return e.endAt ? `${formatTimeIst(e.startAt)} to ${formatTimeIst(e.endAt)}` : formatTimeIst(e.startAt)
}

function Entry({ entry, currency }: { entry: PublicEntry; currency?: string }) {
  const time = timeText(entry)
  const place = entry.kind === 'item' ? entry.placeName : undefined
  return (
    <li className="flex flex-col gap-0.5 px-4 py-3">
      <span className="text-body font-medium break-words">{entryTitle(entry)}</span>
      {(time || place || (entry.kind === 'item' && entry.category)) && (
        <span className="text-body-sm text-muted-foreground">
          {[time, entry.kind === 'item' ? entry.category : undefined, place].filter(Boolean).join(' · ')}
        </span>
      )}
      {entry.kind === 'item' && entry.publicTip && <span className="text-body-sm break-words">{entry.publicTip}</span>}
      {entry.kind === 'item' && entry.estimatedCost && currency && (
        <span className="text-body-sm text-muted-foreground">About {formatMoney(entry.estimatedCost, currency)}</span>
      )}
    </li>
  )
}
