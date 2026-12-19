import { ArrowRight, Copy } from 'lucide-react'
import * as React from 'react'
import { IconCircle } from '@/components/icon-circle'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/sonner'
import { bookingIcon } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { formatDayLabel, formatTimeIst } from '../../shared/time'

export interface TicketField {
  label: string
  value: React.ReactNode
}

type TicketCardProps = {
  /** Booking type key (`booking.type`). */
  type: string
  /** Operator and number, hotel or event name. */
  title: React.ReactNode
  from?: string
  to?: string
  /** For hotels and events, instead of from and to. */
  venue?: string
  /** Booking reference (PNR). Shown large, with a copy button. */
  reference?: string
  /** Seat, gate, terminal, coach and so on. */
  fields?: readonly TicketField[]
  /** YYYY-MM-DD day. */
  day?: string | null
  /** Exact start moment (UTC ISO). */
  startAt?: string | null
  /** Slot for the attachment button (#8). */
  attachment?: React.ReactNode
  className?: string
}

/** A ticket you can read at a glance on a moving bus: route, big reference, the fields that matter. */
export function TicketCard({
  type,
  title,
  from,
  to,
  venue,
  reference,
  fields,
  day,
  startAt,
  attachment,
  className,
}: TicketCardProps) {
  const refId = React.useId()
  const when = [day && formatDayLabel(day), startAt && formatTimeIst(startAt)].filter(Boolean).join(' · ')

  return (
    <Card className={cn('gap-5', className)}>
      <div className="flex items-start gap-3">
        <IconCircle icon={bookingIcon(type)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="text-heading">{title}</h3>
          {when && <p className="text-body text-muted-foreground">{when}</p>}
        </div>
      </div>

      {(from || to || venue) && (
        <p className="flex flex-wrap items-center gap-x-2 text-title">
          {venue ?? (
            <>
              <span>{from}</span>
              <ArrowRight className="size-6 text-muted-foreground" strokeWidth={1.5} aria-label="to" />
              <span>{to}</span>
            </>
          )}
        </p>
      )}

      {reference && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-label text-muted-foreground">Booking reference</span>
            <span id={refId} className="truncate text-data-xl select-all">
              {reference}
            </span>
          </div>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Copy booking reference"
            onClick={() => void copyReference(reference, refId)}
          >
            <Copy strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
      )}

      {fields && fields.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-x-4 gap-y-3">
          {fields.map((f) => (
            <div key={f.label} className="flex flex-col gap-1">
              <dt className="text-label text-muted-foreground">{f.label}</dt>
              <dd className="text-data">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {attachment && <div className="flex flex-wrap gap-2">{attachment}</div>}
    </Card>
  )
}

/** Copies the reference; without clipboard access, selects the text so it can be copied by hand. */
async function copyReference(text: string, elementId: string) {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard')
    await navigator.clipboard.writeText(text)
    toast('Copied')
  } catch {
    const el = document.getElementById(elementId)
    const sel = window.getSelection()
    if (el && sel) {
      const range = document.createRange()
      range.selectNodeContents(el)
      sel.removeAllRanges()
      sel.addRange(range)
    }
    toast('Copy not available, text selected')
  }
}
