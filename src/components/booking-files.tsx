import { CircleCheck, CloudOff, FileText, Image as ImageIcon, Paperclip, RotateCw, Trash2, X } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FileViewer } from '@/components/file-viewer'
import { Button } from '@/components/ui/button'
import { useDeleteAttachment } from '@/lib/booking-files'
import { queueFiles, removeUpload, retryUpload, useUploads, type PickedFile, type Upload } from '@/lib/file-outbox'
import { checkPickedFile, FILE_ACCEPT, formatBytes } from '@/lib/file-rules'
import { fileMark, pastCleanup, type FileMark } from '@/lib/offline-file-rules'
import { useFileStates, useViewerFile } from '@/lib/offline-files'
import { cn } from '@/lib/utils'
import type { AttachmentView, BookingView } from '../../shared/schema/booking-api'
import { todayIst } from '../../shared/time'

/**
 * Ticket files in the booking form and on the details sheet (spec 0007,
 * AC-7 to AC-9). File names are always shown as text.
 */

const fileIcon = (type: string) => (type.startsWith('image/') ? ImageIcon : FileText)

/** "Add files": the system picker (camera too, on a phone). Refused files come back as messages naming them. */
export function AddFilesButton({
  onPick,
  disabled,
  label = 'Add files',
}: {
  onPick: (picked: PickedFile[], refused: string[]) => void
  disabled?: boolean
  label?: string
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const pick = (list: FileList | null) => {
    const picked: PickedFile[] = []
    const refused: string[] = []
    for (const file of Array.from(list ?? [])) {
      const check = checkPickedFile(file)
      if (check.ok) picked.push({ id: uuidv7(), file })
      else refused.push(check.error)
    }
    if (inputRef.current) inputRef.current.value = ''
    onPick(picked, refused)
  }
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={FILE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => pick(e.target.files)}
      />
      <Button variant="secondary" className="self-start" onClick={() => inputRef.current?.click()} disabled={disabled}>
        <Paperclip aria-hidden />
        {label}
      </Button>
    </>
  )
}

function RefusedList({ refused }: { refused: string[] }) {
  if (refused.length === 0) return null
  return (
    <ul role="alert" className="flex flex-col gap-1">
      {refused.map((r) => (
        <li key={r} className="text-body-sm font-medium break-words text-destructive">
          {r}
        </li>
      ))}
    </ul>
  )
}

function Row({
  icon: Icon,
  name,
  meta,
  actions,
  children,
}: {
  icon: React.ElementType
  name: React.ReactNode
  meta?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body break-all">{name}</span>
        {meta && <span className="text-body-sm text-muted-foreground">{meta}</span>}
        {children}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </li>
  )
}

function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** One file kept on the phone: waiting, uploading, or failed with Retry and Remove (spec 0029). */
function UploadRow({ upload: u, online, onOpen }: { upload: Upload; online: boolean; onOpen?: (u: Upload) => void }) {
  const name = onOpen ? (
    <button
      type="button"
      onClick={() => onOpen(u)}
      className="-my-2 rounded-sm py-2 text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {u.fileName}
    </button>
  ) : (
    u.fileName
  )
  if (u.status === 'uploading') {
    return (
      <Row icon={fileIcon(u.contentType)} name={name} meta={`Uploading · ${formatBytes(u.size)}`}>
        <Progress value={u.progress} label={`Uploading ${u.fileName}`} />
      </Row>
    )
  }
  const remove = (
    <Button variant="ghost" size="icon" aria-label={`Remove ${u.fileName}`} onClick={() => void removeUpload(u.id)}>
      <X aria-hidden />
    </Button>
  )
  if (u.status === 'waiting') {
    return (
      <Row
        icon={fileIcon(u.contentType)}
        name={name}
        meta={`${online ? 'Waiting to upload' : 'Waiting for a signal'} · ${formatBytes(u.size)} · only on this phone`}
        actions={remove}
      />
    )
  }
  return (
    <Row
      icon={fileIcon(u.contentType)}
      name={name}
      meta={<span className="font-medium text-destructive">Couldn't upload{u.error ? `. ${u.error}` : ''}</span>}
      actions={
        <>
          <Button variant="ghost" className="px-3" onClick={() => void retryUpload(u.id)} disabled={!online}>
            <RotateCw aria-hidden />
            Retry
          </Button>
          {remove}
        </>
      }
    />
  )
}

/**
 * The form's files (AC-7, AC-8): picked here, uploaded after the booking
 * saves. While saving, each shows its own progress.
 */
export function FormFiles({
  picked,
  onPickedChange,
  saving,
  online,
}: {
  picked: PickedFile[]
  onPickedChange: (next: PickedFile[]) => void
  saving: boolean
  online: boolean
}) {
  const [refused, setRefused] = React.useState<string[]>([])
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1 text-label text-muted-foreground">Files</legend>
      <p className="text-body-sm text-muted-foreground">
        PDF, JPEG, PNG, WebP or HEIC, up to 10 MB each. They are kept on this phone and upload when there is a signal.
      </p>
      {picked.length > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {picked.map((p) => {
            return (
              <Row
                key={p.id}
                icon={fileIcon(p.file.type)}
                name={p.file.name}
                meta={formatBytes(p.file.size)}
                actions={
                  !saving && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${p.file.name}`}
                      onClick={() => onPickedChange(picked.filter((x) => x.id !== p.id))}
                    >
                      <X aria-hidden />
                    </Button>
                  )
                }
              />
            )
          })}
        </ul>
      )}
      <RefusedList refused={refused} />
      {!online && picked.length > 0 && (
        <p className="text-body-sm text-muted-foreground">No signal. Files upload once you are back online.</p>
      )}
      <AddFilesButton
        disabled={saving}
        onPick={(more, bad) => {
          setRefused(bad)
          onPickedChange([...picked, ...more])
        }}
      />
    </fieldset>
  )
}

const MARK_TEXT: Record<Exclude<FileMark, null>, string> = {
  saved: 'Saved offline',
  'not-saved': 'Not saved offline',
  unavailable: 'Not available offline',
}

/** Size, then the phone copy's status in words, with an icon that only repeats it (spec 0011, AC-18). */
function FileMeta({ size, mark }: { size: number; mark: FileMark }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5">
      {formatBytes(size)}
      {mark && (
        <>
          <span aria-hidden>·</span>
          <span className={cn('inline-flex items-center gap-1', mark === 'saved' && 'text-success-foreground')}>
            {mark === 'saved' ? (
              <CircleCheck className="size-3.5" aria-hidden />
            ) : (
              <CloudOff className="size-3.5" aria-hidden />
            )}
            {MARK_TEXT[mark]}
          </span>
        </>
      )}
    </span>
  )
}

/**
 * The details sheet's Files section (AC-6 to AC-9): tap a file to open it in
 * the app, delete with a confirm, add more that upload at once. Each file says
 * whether it is saved on the phone (spec 0011, AC-17, AC-18).
 */
export function BookingFiles({
  booking,
  online,
  tripEndDay,
}: {
  booking: BookingView
  online: boolean
  tripEndDay: string
}) {
  const uploads = useUploads(booking.id)
  const del = useDeleteAttachment(booking.tripId)
  const states = useFileStates(booking.tripId)
  const past = pastCleanup(tripEndDay, todayIst())
  const [refused, setRefused] = React.useState<string[]>([])
  const [confirm, setConfirm] = React.useState<AttachmentView | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [viewing, setViewing] = React.useState<{ id: string; fileName: string; contentType: string } | null>(null)
  const [viewerOpen, setViewerOpen] = React.useState(false)
  const viewerFile = useViewerFile(viewerOpen && viewing ? { tripId: booking.tripId, attachmentId: viewing.id } : null)
  // Confirmed files leave the upload list as they land in the booking.
  const pending = uploads.filter((u) => !booking.attachments.some((a) => a.id === u.id))
  const empty = booking.attachments.length === 0 && pending.length === 0

  return (
    <section aria-labelledby={`files-${booking.id}`} className="flex flex-col gap-2">
      <h3 id={`files-${booking.id}`} className="text-label text-muted-foreground">
        Files
      </h3>
      {empty && (
        <p className="text-body-sm text-muted-foreground">
          No files yet. Add the ticket PDF or a screenshot of the voucher.
        </p>
      )}
      {!empty && (
        <ul className="flex flex-col divide-y divide-border">
          {booking.attachments.map((a) => {
            const mark = fileMark(states.get(a.id), { online, pastCleanup: past })
            const canOpen = mark !== 'unavailable'
            return (
              <Row
                key={a.id}
                icon={fileIcon(a.contentType)}
                name={
                  <button
                    type="button"
                    onClick={() => {
                      setViewing(a)
                      setViewerOpen(true)
                    }}
                    disabled={!canOpen}
                    className={cn(
                      '-my-2 rounded-sm py-2 text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      !canOpen && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    {a.fileName}
                  </button>
                }
                meta={<FileMeta size={a.size} mark={mark} />}
                actions={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${a.fileName}`}
                    className="text-destructive"
                    disabled={!online}
                    onClick={() => {
                      setConfirm(a)
                      setConfirmOpen(true)
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                }
              />
            )
          })}
          {pending.map((u) => (
            <UploadRow
              key={u.id}
              upload={u}
              online={online}
              onOpen={(x) => {
                setViewing({ id: x.id, fileName: x.fileName, contentType: x.contentType })
                setViewerOpen(true)
              }}
            />
          ))}
        </ul>
      )}
      <RefusedList refused={refused} />
      <AddFilesButton
        onPick={(picked, bad) => {
          setRefused(bad)
          if (picked.length)
            void queueFiles(booking.tripId, booking.id, picked).then(
              (more) => more.length && setRefused([...bad, ...more]),
            )
        }}
      />
      {confirm && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Delete ${confirm.fileName}?`}
          body="It goes for everyone in the trip. This can't be undone."
          confirmLabel="Delete"
          destructive
          onConfirm={() => del.mutate(confirm.id)}
        />
      )}
      {viewing && (
        <FileViewer
          open={viewerOpen}
          onOpenChange={setViewerOpen}
          fileName={viewing.fileName}
          contentType={viewing.contentType}
          file={viewerFile}
        />
      )}
    </section>
  )
}
