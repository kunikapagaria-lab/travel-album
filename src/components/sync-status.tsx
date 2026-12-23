import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react'
import * as React from 'react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import type { FailedChange } from '@/lib/device-store'
import { useOnline } from '@/lib/hooks'
import { filesWaitingText } from '@/lib/file-outbox-rules'
import { useWaitingFilesCount } from '@/lib/file-outbox'
import { discardFailed, retryFailed, useFailedChanges, useWaitingCount } from '@/lib/offline-queue'
import { useSyncing } from '@/lib/sync'

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/**
 * The slim status pill at the top (spec 0011, AC-12): "Offline" with the
 * waiting count, "Syncing…" while changes send or a sync request is in
 * flight, and a way into the Didn't sync list. Hidden when online with
 * nothing waiting, sending, syncing or failed.
 */
export function SyncStatus() {
  const online = useOnline()
  const waiting = useWaitingCount()
  const files = useWaitingFilesCount()
  const failed = useFailedChanges()
  // Only a slow sync shows: a normal save or refresh finishes well before this, so the pill rarely covers a title.
  const syncing = useSettledFlag(useSyncing(), 2000)
  const [listOpen, setListOpen] = React.useState(false)
  const roots = failed.filter((f) => f.groupId === null)

  const show = !online || waiting > 0 || files > 0 || syncing || roots.length > 0
  return (
    <>
      {show && (
        <div
          role="status"
          className="fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-popover py-1 pr-1 pl-3 text-body-sm text-popover-foreground shadow-float"
        >
          {!online ? (
            <span className="flex items-center gap-1.5 py-1">
              <CloudOff className="size-4" aria-hidden />
              Offline
              {waiting > 0 && ` · ${plural(waiting, 'change', 'changes')} waiting`}
              {files > 0 && ` · ${filesWaitingText(files)}`}
            </span>
          ) : waiting > 0 || syncing ? (
            <span className="flex items-center gap-1.5 py-1">
              <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              Syncing…
            </span>
          ) : files > 0 ? (
            <span className="flex items-center gap-1.5 py-1">
              <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
              {filesWaitingText(files)}
            </span>
          ) : null}
          {roots.length > 0 ? (
            <button
              type="button"
              className="flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium text-destructive hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => setListOpen(true)}
            >
              <TriangleAlert className="size-4" aria-hidden />
              {plural(roots.length, "change didn't sync", "changes didn't sync")}
            </button>
          ) : (
            <span className="pr-2" />
          )}
        </div>
      )}
      <FailedChangesSheet open={listOpen} onOpenChange={setListOpen} rows={failed} />
    </>
  )
}

/** True once `on` has stayed true for `ms`, so a quick background sync never flashes the bar. */
function useSettledFlag(on: boolean, ms: number): boolean {
  const [settled, setSettled] = React.useState(false)
  React.useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setSettled(true), ms)
    return () => {
      clearTimeout(t)
      setSettled(false)
    }
  }, [on, ms])
  return on && settled
}

/** Changes the server refused, with why, to retry or discard (AC-11). */
function FailedChangesSheet({
  open,
  onOpenChange,
  rows,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  rows: FailedChange[]
}) {
  const roots = rows.filter((r) => r.groupId === null)
  const followers = (id: string) => rows.filter((r) => r.groupId === id).length

  React.useEffect(() => {
    if (open && roots.length === 0) onOpenChange(false)
  }, [open, roots.length, onOpenChange])

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Didn't sync"
      description="The server refused these changes. Retry to send them again, or discard them."
    >
      <ul className="flex flex-col gap-3">
        {roots.map((r) => {
          const more = followers(r.id)
          return (
            <li key={r.id} className="flex flex-col gap-2 rounded-lg border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-body font-medium">{r.label}</span>
                {more > 0 && (
                  <span className="text-body-sm text-muted-foreground">
                    and {plural(more, 'later change', 'later changes')}
                  </span>
                )}
                <span className="text-body-sm text-muted-foreground">{r.reason}</span>
              </div>
              <div className="flex gap-2 self-end">
                <Button variant="ghost" onClick={() => void discardFailed(r.id)}>
                  Discard
                </Button>
                <Button variant="secondary" onClick={() => void retryFailed(r.id)}>
                  Retry
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </ResponsiveSheet>
  )
}
