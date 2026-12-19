import { Check } from 'lucide-react'
import * as React from 'react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import {
  buildPart,
  EXPORT_FAILED,
  ExportError,
  markExported,
  planExport,
  readImage,
  saveBlob,
  type ExportAlbumFacts,
  type ExportPlan,
} from '@/lib/album-export'
import { partSummary, planHeadline, type PlannedPart } from '@/lib/export-rules'

/**
 * The Export sheet on the Album page (spec 0017). It reads the photo list once
 * when it opens (AC-19), says what will be saved (AC-2) and builds one part at a
 * time, only when you tap that part's button (AC-13). It is a modal sheet, so
 * the album behind it cannot change while a part is being built; closing it
 * stops a build that is running.
 */
export function ExportSheet({
  open,
  onOpenChange,
  userId,
  tripId,
  album,
  titles,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  tripId: string
  album: ExportAlbumFacts
  /** Item and booking titles by id, from the saved trip data (AC-9). */
  titles: ReadonlyMap<string, string>
}) {
  const [plan, setPlan] = React.useState<ExportPlan | null>(null)
  const [planFailed, setPlanFailed] = React.useState(false)
  const [saved, setSaved] = React.useState<ReadonlySet<number>>(new Set())
  const [left, setLeft] = React.useState<Readonly<Record<number, string[]>>>({})
  const [building, setBuilding] = React.useState<{ part: number; done: number; total: number } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const abortRef = React.useRef<AbortController | null>(null)
  const markedRef = React.useRef(false)
  const albumRef = React.useRef(album)
  React.useEffect(() => {
    albumRef.current = album
  })

  // The plan is made once per opening, so photos added or removed later show after closing and reopening (AC-19).
  React.useEffect(() => {
    if (!open) return
    let live = true
    setPlan(null)
    setPlanFailed(false)
    setSaved(new Set())
    setLeft({})
    setError(null)
    markedRef.current = false
    planExport(userId, tripId, albumRef.current)
      .then((p) => live && setPlan(p))
      .catch(() => live && setPlanFailed(true))
    return () => {
      live = false
      abortRef.current?.abort()
    }
  }, [open, userId, tripId])

  const several = (plan?.parts.length ?? 0) > 1

  const save = async (part: PlannedPart) => {
    if (!plan || building) return
    setError(null)
    const controller = new AbortController()
    abortRef.current = controller
    setBuilding({ part: part.number, done: 0, total: part.count })
    try {
      const built = await buildPart(plan, part, {
        titles,
        read: readImage,
        signal: controller.signal,
        onProgress: (done, total) => setBuilding({ part: part.number, done, total }),
      })
      saveBlob(built.blob, built.fileName)
      setLeft((old) => ({ ...old, [part.number]: built.skipped }))
      const next = new Set(saved).add(part.number)
      setSaved(next)
      if (next.size === plan.parts.length && !markedRef.current) {
        markedRef.current = true
        await markExported(userId, tripId).catch(() => undefined)
      }
    } catch (e) {
      if (!(e instanceof ExportError && e.kind === 'cancelled'))
        setError(e instanceof ExportError ? e.message : EXPORT_FAILED)
    } finally {
      setBuilding(null)
      abortRef.current = null
    }
  }

  const allSaved = plan !== null && plan.parts.length > 0 && saved.size === plan.parts.length

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Export album"
      description="A copy for your computer. The app can't read it back in yet, and photos are saved at the size the album holds them."
      footer={
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {planFailed && (
          <p role="alert" className="text-body">
            Couldn't read your photos from this device. Close this and try again.
          </p>
        )}
        {!plan && !planFailed && (
          <p role="status" className="text-body text-muted-foreground">
            Counting your photos
          </p>
        )}
        {plan && plan.parts.length === 0 && <p className="text-body">There are no photos to export.</p>}
        {plan && plan.parts.length > 0 && (
          <>
            <div className="flex flex-col gap-1">
              <p className="text-body font-medium">{planHeadline(plan.parts)}</p>
              <p className="text-body-sm text-muted-foreground">
                {several
                  ? 'Save every part, then unzip them all into one folder to see the whole album. Each part also opens on its own: open index.html inside it.'
                  : 'On a computer, unzip it and open index.html to see your photos by day.'}
              </p>
            </div>
            <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
              {plan.parts.map((part) => (
                <PartRow
                  key={part.number}
                  part={part}
                  several={several}
                  saved={saved.has(part.number)}
                  skipped={left[part.number] ?? []}
                  building={building?.part === part.number ? building : null}
                  locked={building !== null}
                  onSave={() => void save(part)}
                  onCancel={() => abortRef.current?.abort()}
                />
              ))}
            </ul>
          </>
        )}
        {error && (
          <p role="alert" className="text-body">
            {error}
          </p>
        )}
        {allSaved && (
          <p role="status" className="text-body font-medium">
            {several ? 'Every part is saved.' : 'Saved.'} Look in your downloads folder.
          </p>
        )}
      </div>
    </ResponsiveSheet>
  )
}

function PartRow({
  part,
  several,
  saved,
  skipped,
  building,
  locked,
  onSave,
  onCancel,
}: {
  part: PlannedPart
  several: boolean
  saved: boolean
  skipped: string[]
  building: { done: number; total: number } | null
  locked: boolean
  onSave: () => void
  onCancel: () => void
}) {
  const [showNames, setShowNames] = React.useState(false)
  const title = several ? `Part ${part.number} of ${part.of}` : 'Your album'
  const label = several ? `part ${part.number}` : 'ZIP'
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-medium">{title}</span>
          <span className="text-body-sm text-muted-foreground">{partSummary(part)}</span>
        </span>
        {!building && (
          <Button type="button" variant={saved ? 'outline' : 'primary'} disabled={locked} onClick={onSave}>
            {saved ? (
              <>
                <Check aria-hidden />
                Saved, save again
              </>
            ) : (
              `Save ${label}`
            )}
          </Button>
        )}
      </div>
      {building && (
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="sr-only" role="status">
              {several ? `Preparing part ${part.number} of ${part.of}` : 'Preparing your ZIP'}
            </p>
            <p aria-hidden className="text-body-sm">
              {several ? `Preparing part ${part.number} of ${part.of}, ` : 'Preparing your ZIP, '}
              {Math.min(building.done + 1, building.total)} of {building.total}
            </p>
            <div
              role="progressbar"
              aria-label={several ? `Part ${part.number} progress` : 'Progress'}
              aria-valuemin={0}
              aria-valuemax={building.total}
              aria-valuenow={building.done}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-(--duration-base)"
                style={{ width: `${building.total ? (building.done / building.total) * 100 : 0}%` }}
              />
            </div>
          </div>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
      {skipped.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-body-sm" role="status">
            {skipped.length} {skipped.length === 1 ? "photo couldn't" : "photos couldn't"} be read and{' '}
            {skipped.length === 1 ? 'was' : 'were'} left out
          </p>
          <button
            type="button"
            aria-expanded={showNames}
            onClick={() => setShowNames((v) => !v)}
            className="press min-h-11 self-start text-body font-medium text-primary underline-offset-4 hover:underline"
          >
            {showNames ? 'Hide' : 'Show'}
          </button>
          {showNames && (
            <ul className="flex flex-col gap-1 text-body-sm text-muted-foreground">
              {skipped.map((name, i) => (
                <li key={`${name}-${i}`} className="break-all">
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}
