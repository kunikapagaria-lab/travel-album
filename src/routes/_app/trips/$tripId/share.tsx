import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { ArrowLeft, Copy, Download, ExternalLink, Link2Off, Share2 } from 'lucide-react'
import { FormMessage } from '@/components/auth-layout'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/empty-state'
import { ListGroup, ListRow } from '@/components/list-row'
import { SectionHeader } from '@/components/section-header'
import { SharedDays } from '@/components/shared-itinerary'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/sonner'
import { useOnline } from '@/lib/hooks'
import { makeItineraryPdf, PdfError, sendPdf } from '@/lib/pdf'
import { undrawableText } from '@/lib/pdf-rules'
import { shareUrl } from '@/lib/share-rules'
import { bookingsQuery } from '@/lib/bookings'
import { itemsQuery } from '@/lib/items'
import { shareQuery, usePublishShare, useSaveShare, useUnpublishShare } from '@/lib/share'
import { BOOKING_WORDS } from '@/lib/share-rules'
import { errorText, OFFLINE_SAVE, tripQuery } from '@/lib/trips'
import type { PutShareInput } from '../../../../../shared/schema/shared-itinerary'
import { formatDayLabel, istDayOf } from '../../../../../shared/time'
import * as React from 'react'

export const Route = createFileRoute('/_app/trips/$tripId/share')({
  // Only the owner shares (spec 0024, AC-7); everyone else goes to Plan. The server checks again.
  beforeLoad: async ({ context, params }) => {
    const trip = await context.queryClient.ensureQueryData(tripQuery(params.tripId)).catch(() => null)
    if (trip && trip.myRole !== 'owner') {
      throw redirect({ to: '/trips/$tripId/plan', params: { tripId: params.tripId }, replace: true })
    }
  },
  component: SharePage,
})

/**
 * Share (spec 0024): publish a read only copy of the itinerary, copy its link, update it
 * after the plan changes, or turn it off. It needs a signal and nothing is queued (AC-8).
 */
function SharePage() {
  const { tripId } = Route.useParams()
  const online = useOnline()
  const share = useQuery(shareQuery(tripId))
  const publish = usePublishShare(tripId)
  const unpublish = useUnpublishShare(tripId)
  const save = useSaveShare(tripId)
  const items = useQuery(itemsQuery(tripId))
  const bookings = useQuery(bookingsQuery(tripId))
  const [confirmOff, setConfirmOff] = React.useState(false)
  // The PDF is made on this phone from the preview (spec 0025). One at a time, so a second tap does nothing (AC-4).
  const [makingPdf, setMakingPdf] = React.useState(false)
  const [pdfNote, setPdfNote] = React.useState('')

  const back = (
    <Link
      to="/trips/$tripId"
      params={{ tripId }}
      className="press -ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-sm px-2 text-body-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Back to the trip
    </Link>
  )

  if (share.isPending) {
    return (
      <>
        {back}
        <Skeleton role="status" aria-label="Loading sharing" className="h-40 rounded-xl" />
      </>
    )
  }
  if (!share.data) {
    return (
      <>
        {back}
        <ErrorState message={errorText(share.error)} onRetry={() => void share.refetch()} retrying={share.isFetching} />
      </>
    )
  }

  const s = share.data
  const published = s.state === 'published' && s.slug !== null
  const link = published ? shareUrl(window.location.origin, s.slug!) : null
  // While a change is on its way, show it at once instead of waiting for the answer.
  const choice: PutShareInput =
    save.isPending && save.variables
      ? save.variables
      : { hiddenItemIds: s.hiddenItemIds, hiddenBookingIds: s.hiddenBookingIds, showCosts: s.showCosts }
  const change = (next: Partial<PutShareInput>) =>
    save.mutate({ ...choice, ...next }, { onError: (e) => toast(errorText(e)) })
  const flip = (ids: string[], id: string, show: boolean) => (show ? ids.filter((x) => x !== id) : [...ids, id])
  const shownItems = [...(items.data ?? [])]
    .filter((i) => i.startDay)
    .sort((a, b) => a.startDay!.localeCompare(b.startDay!) || a.title.localeCompare(b.title))
  const shownBookings = [...(bookings.data ?? [])].sort(
    (a, b) => a.startDay.localeCompare(b.startDay) || a.title.localeCompare(b.title),
  )
  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action()
      toast(done)
    } catch (e) {
      toast(errorText(e))
    }
  }
  const undrawable = undrawableText(s.preview)
  const makePdf = async () => {
    if (makingPdf) return
    setMakingPdf(true)
    setPdfNote('Making the PDF')
    try {
      const { blob, fileName } = await makeItineraryPdf(s.preview)
      const result = await sendPdf(blob, fileName)
      // Closing the share sheet is a choice, not a failure, so it gets no message.
      const done =
        result === 'saved' ? 'The PDF is saved to your downloads' : result === 'shared' ? 'The PDF is shared' : ''
      setPdfNote(done)
      if (done) toast(done)
    } catch (e) {
      const message = e instanceof PdfError ? e.message : "Couldn't make the PDF. Try again."
      setPdfNote(message)
      toast(message)
    } finally {
      setMakingPdf(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!)
      toast('Link copied')
    } catch {
      toast("Couldn't copy. Select the link and copy it by hand.")
    }
  }

  return (
    <>
      {back}
      <h2 className="text-display-sm">Share the itinerary</h2>
      <p className="text-body text-muted-foreground">
        Make a read only page of your plan that anyone with the link can open, with no account. It never shows tickets,
        booking references, phone numbers, contacts, files or money.
      </p>

      {!online && <FormMessage tone="note">{OFFLINE_SAVE} Sharing needs a signal.</FormMessage>}

      <section aria-labelledby="share-link" className="flex flex-col gap-3">
        <SectionHeader id="share-link" title={published ? 'Shared' : 'Not shared'} />
        <div className="flex flex-col gap-4 rounded-xl bg-card px-4 py-4 shadow-card">
          {published ? (
            <>
              <p className="text-body-sm break-all" data-testid="share-link">
                {link}
              </p>
              {s.changedSincePublish && (
                <p role="status" className="text-body-sm font-medium">
                  Changed since you published. The page people see is still the older copy.
                </p>
              )}
              <p className="text-body-sm text-muted-foreground">
                Anyone with this link can see the page. Published{' '}
                {s.publishedAt ? formatDayLabel(istDayOf(s.publishedAt)) : ''}.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void copy()}>
                  <Copy aria-hidden className="size-4" />
                  Copy link
                </Button>
                {s.changedSincePublish && (
                  <Button
                    variant="secondary"
                    loading={publish.isPending}
                    disabled={!online || s.entryCount === 0}
                    onClick={() => void run(() => publish.mutateAsync(), 'Shared page updated')}
                  >
                    Update the page
                  </Button>
                )}
                <Button asChild variant="outline">
                  <a href={link!} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden className="size-4" />
                    Open the page
                  </a>
                </Button>
              </div>
            </>
          ) : (
            <p className="text-body">
              {s.entryCount === 0
                ? 'Nothing to share yet. Add plans or bookings to the trip first.'
                : `The page would show ${s.entryCount} ${s.entryCount === 1 ? 'entry' : 'entries'} across the trip's days.`}
            </p>
          )}
          {!published && (
            <Button
              className="self-start"
              loading={publish.isPending}
              disabled={!online || s.entryCount === 0}
              onClick={() => void run(() => publish.mutateAsync(), 'Shared. Copy the link to send it.')}
            >
              <Share2 aria-hidden className="size-4" />
              Publish
            </Button>
          )}
        </div>
      </section>

      <section aria-labelledby="share-show" className="flex flex-col gap-3">
        <SectionHeader id="share-show" title="What to show" />
        <ListGroup>
          <ListRow
            title="Rough costs"
            meta="The typed cost on each item. Never expenses or booking prices."
            trailing={
              <Switch
                aria-label="Show rough costs"
                checked={choice.showCosts}
                disabled={!online}
                onCheckedChange={(v) => change({ showCosts: v })}
              />
            }
          />
          {shownItems.map((i) => (
            <ListRow
              key={i.id}
              title={i.title}
              meta={formatDayLabel(i.startDay!)}
              trailing={
                <Switch
                  aria-label={`Show ${i.title}`}
                  checked={!choice.hiddenItemIds.includes(i.id)}
                  disabled={!online}
                  onCheckedChange={(v) => change({ hiddenItemIds: flip(choice.hiddenItemIds, i.id, v) })}
                />
              }
            />
          ))}
          {shownBookings.map((b) => (
            <ListRow
              key={b.id}
              title={b.title}
              meta={`${BOOKING_WORDS[b.type]} · ${formatDayLabel(b.startDay)}`}
              trailing={
                <Switch
                  aria-label={`Show ${b.title}`}
                  checked={!choice.hiddenBookingIds.includes(b.id)}
                  disabled={!online}
                  onCheckedChange={(v) => change({ hiddenBookingIds: flip(choice.hiddenBookingIds, b.id, v) })}
                />
              }
            />
          ))}
        </ListGroup>
        {items.isPending || bookings.isPending ? <Skeleton aria-hidden className="h-14 rounded-xl" /> : null}
      </section>

      <section aria-labelledby="share-preview" className="flex flex-col gap-6">
        <SectionHeader id="share-preview" title="Preview of the page" />
        <div className="flex flex-col gap-8">
          {s.entryCount === 0 ? (
            <p className="px-1 text-body text-muted-foreground">Nothing would show yet.</p>
          ) : (
            <SharedDays days={s.preview.days} currency={s.preview.currency} />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Button
            className="self-start"
            variant="secondary"
            loading={makingPdf}
            disabled={s.entryCount === 0}
            onClick={() => void makePdf()}
          >
            <Download aria-hidden className="size-4" />
            Download PDF
          </Button>
          <p className="text-body-sm text-muted-foreground">
            {s.entryCount === 0
              ? 'Nothing to share yet.'
              : 'A copy of this page as it is now, to send as a file. Once you send it, turning off the link will not take it back.'}
          </p>
          {undrawable.length > 0 && (
            <FormMessage tone="note">
              The PDF can draw English and Hindi. These would show a plain box where a letter cannot be drawn:{' '}
              {undrawable.slice(0, 5).join(', ')}
              {undrawable.length > 5 ? ` and ${undrawable.length - 5} more` : ''}. You can still download it, or change
              the words first.
            </FormMessage>
          )}
          <p role="status" className="sr-only">
            {pdfNote}
          </p>
        </div>
      </section>

      {published && (
        <Button variant="ghost" className="min-h-11 self-start" disabled={!online} onClick={() => setConfirmOff(true)}>
          <Link2Off aria-hidden className="size-4" />
          Turn off sharing
        </Button>
      )}
      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title="Turn off sharing?"
        body="The link stops working right away. If you share again later, you get a new link."
        confirmLabel="Turn off"
        destructive
        onConfirm={() => {
          setConfirmOff(false)
          void run(() => unpublish.mutateAsync(), 'Sharing is off')
        }}
      />
    </>
  )
}
