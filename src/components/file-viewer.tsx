import { Download, FileWarning } from 'lucide-react'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { viewerKind } from '@/lib/offline-file-rules'
import type { ViewerFile } from '@/lib/offline-files'

type FileViewerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileName: string
  contentType: string
  file: ViewerFile
}

/**
 * A ticket file inside the app (spec 0011, AC-17): an image, or a PDF in a
 * frame, with Download as the fallback. A new tab is unreliable in the
 * installed iPhone app, so files never leave the app to open.
 */
export function FileViewer({ open, onOpenChange, fileName, contentType, file }: FileViewerProps) {
  const kind = viewerKind(contentType)
  // The image this browser couldn't decode (HEIC outside Safari); a new file starts unbroken.
  const [brokenUrl, setBrokenUrl] = React.useState<string | null>(null)
  const ready = file.status === 'ready'
  const broken = ready && brokenUrl === file.url
  const description =
    file.status === 'error' ? file.message : ready ? (file.saved ? 'Saved offline' : 'Opened online') : 'Opening…'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[calc(100dvh-2rem)] max-w-5xl">
        <DialogHeader>
          <DialogTitle className="break-all">{fileName}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-4">
          {file.status === 'loading' && <Skeleton className="size-full rounded-lg" />}
          {file.status === 'error' && <Fallback text={file.message} />}
          {ready && (kind === 'download' || broken) && (
            <Fallback text="This file can't be shown here. Download it to open it." />
          )}
          {ready && kind === 'image' && !broken && (
            <img
              src={file.url}
              alt={fileName}
              onError={() => setBrokenUrl(file.url)}
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          )}
          {ready && kind === 'pdf' && (
            <iframe src={file.url} title={fileName} className="size-full rounded-lg border bg-card" />
          )}
        </div>

        <DialogFooter>
          {ready && (
            <Button variant={kind === 'download' || broken ? 'primary' : 'secondary'} asChild>
              <a href={file.url} download={fileName}>
                <Download aria-hidden />
                Download
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Fallback({ text }: { text: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 text-center">
      <FileWarning className="size-8 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <p className="text-body text-muted-foreground">{text}</p>
    </div>
  )
}
