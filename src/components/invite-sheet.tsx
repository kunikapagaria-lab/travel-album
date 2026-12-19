import { Copy, Link2, RefreshCw, Share2 } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/sonner'
import { useOnline } from '@/lib/hooks'
import { shareText } from '@/lib/trip-form'
import { errorText, OFFLINE_SAVE } from '@/lib/trips'

type InviteSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  tripName: string
  /** The full join link, or null when the trip has none. */
  link: string | null
  /** Only the owner gets "Reset link". */
  canReset: boolean
  onReset: () => Promise<unknown>
}

/**
 * Share the invite link (AC-7): the phone's share sheet when it has one, and
 * Copy link everywhere. The owner can reset the link after confirming, which
 * stops the old one working.
 */
export function InviteSheet({ open, onOpenChange, tripName, link, canReset, onReset }: InviteSheetProps) {
  const online = useOnline()
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = React.useState(false)
  const [resetting, setResetting] = React.useState(false)
  const [resetError, setResetError] = React.useState<string | null>(null)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setConfirming(false)
      setResetError(null)
    }
  }

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copied')
    } catch {
      inputRef.current?.select()
      toast('Select the link and copy it yourself. This browser blocked copying.')
    }
  }

  const share = async () => {
    if (!link) return
    try {
      await navigator.share({ title: tripName, text: shareText(tripName), url: link })
    } catch {
      // Closing the share sheet is not an error worth showing.
    }
  }

  const reset = async () => {
    setResetting(true)
    setResetError(null)
    try {
      await onReset()
      setConfirming(false)
      toast('New link made. The old one no longer works.')
    } catch (e) {
      setResetError(errorText(e))
    } finally {
      setResetting(false)
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Invite people"
      description="Anyone with this link can see the trip's name and dates and join as an editor."
      footer={
        confirming ? (
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={resetting}>
              Keep this link
            </Button>
            <Button variant="destructive" onClick={() => void reset()} loading={resetting} disabled={!online}>
              Reset link
            </Button>
          </>
        ) : (
          <>
            {canShare && (
              <Button variant="secondary" onClick={() => void share()} disabled={!link}>
                <Share2 aria-hidden />
                Share
              </Button>
            )}
            <Button onClick={() => void copy()} disabled={!link}>
              <Copy aria-hidden />
              Copy link
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3 rounded-lg bg-muted p-2 pl-4">
          <Link2 className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <Input
            ref={inputRef}
            readOnly
            aria-label="Invite link"
            value={link ?? 'No invite link yet'}
            onFocus={(e) => e.currentTarget.select()}
            className="h-11 border-0 bg-transparent px-0 text-body-sm"
          />
        </div>

        {confirming ? (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3"
          >
            <p className="text-body font-semibold">Reset the invite link?</p>
            <p className="text-body-sm text-foreground">
              The old link stops working at once. People already in the trip stay in. Send the new link to anyone still
              joining.
            </p>
          </div>
        ) : (
          canReset && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="press inline-flex min-h-11 items-center gap-2 self-start rounded-full px-1 text-body-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              <RefreshCw className="size-4" aria-hidden />
              Link shared with the wrong person? Reset link
            </button>
          )
        )}

        {confirming && !online && <FormMessage tone="note">{OFFLINE_SAVE}</FormMessage>}
        {resetError && <FormMessage>{resetError}</FormMessage>}
      </div>
    </ResponsiveSheet>
  )
}
