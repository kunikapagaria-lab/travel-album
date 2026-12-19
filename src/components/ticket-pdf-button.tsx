import { FileText } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { Button } from '@/components/ui/button'
import type { PickedFile } from '@/lib/booking-files'
import type { BookingFormValues } from '@/lib/bookings'
import { checkPickedFile } from '@/lib/file-rules'
import { formFromTicket } from '@/lib/ticket-form'
import { parseTicketSegments } from '@/lib/ticket-parse'
import type { BookingType } from '../../shared/schema/booking'

/**
 * "Fill from a PDF ticket" (spec 0019): reads the PDF on this device, fills the
 * booking form from it and keeps the PDF to attach on save.
 */
export function TicketPdfButton({
  newForm,
  year,
  onFilled,
  onFilledMany,
}: {
  newForm: (type: BookingType) => BookingFormValues
  /** For dates printed without a year. */
  year: number
  onFilled: (values: BookingFormValues, file: PickedFile, note: string) => void
  /** The PDF holds several tickets (a return flight, say): all of them, to tick before adding. */
  onFilledMany?: (list: BookingFormValues[], file: PickedFile) => void
}) {
  const input = React.useRef<HTMLInputElement>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const read = async (file: File) => {
    setError(null)
    const check = checkPickedFile(file)
    if (!check.ok) return setError(check.error)
    setBusy(true)
    try {
      const { pdfText } = await import('@/lib/pdf-text')
      const text = await pdfText(file)
      if (text.trim().length < 20) {
        return setError('This PDF has no readable text (it looks like a scan). Reading photos and scans comes next.')
      }
      const found = parseTicketSegments(text, year)
      const picked = { id: uuidv7(), file }
      if (found.length > 1 && onFilledMany) return onFilledMany(found.map((f) => formFromTicket(f, newForm).values), picked)
      const { values, note } = formFromTicket(found[0]!, newForm)
      onFilled(values, picked, note)
    } catch {
      setError("Couldn't open this PDF. It may be password protected or damaged.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="outline" loading={busy} onClick={() => input.current?.click()}>
        <FileText aria-hidden />
        Fill from a PDF ticket
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void read(file)
        }}
      />
      <p className="text-body-sm text-muted-foreground">Read on your device. The PDF is attached to the booking when you add it.</p>
      {error && <FormMessage>{error}</FormMessage>}
    </div>
  )
}
