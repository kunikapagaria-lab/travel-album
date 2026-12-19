import { CalendarDays, Heart, ImageIcon, Link2, Pencil, Share2, Download, Trash2, X, Ellipsis } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { type AlbumPhoto, canShareFiles, getFull, useBlobUrl } from '@/lib/album'
import { backupLabel } from '@/lib/photo-sync-rules'
import { ensureFull } from '@/lib/photo-sync'
import { cn } from '@/lib/utils'

/**
 * The full screen viewer (spec 0016, AC-6). Photos sit side by side on a
 * scroll snap track, so swiping is the browser's own and pinch zoom is too.
 * Only the open photo and its two neighbours load their full image.
 */

export interface ViewerMeta {
  /** "Day 2, Tue 4 Mar" or "Not on a trip day". */
  dayText: string
  /** The attached item or booking, "An item that was removed", or null. */
  linkText: string | null
  isCover: boolean
}

type ViewerProps = {
  photos: AlbumPhoto[]
  currentId: string
  metaOf: (p: AlbumPhoto) => ViewerMeta
  onChangeId: (id: string) => void
  onClose: () => void
  onFavorite: (p: AlbumPhoto) => void
  onCaption: (p: AlbumPhoto) => void
  onMove: (p: AlbumPhoto) => void
  onAttach: (p: AlbumPhoto) => void
  onCover: (p: AlbumPhoto, makeCover: boolean) => void
  onShare: (p: AlbumPhoto) => void
  onDelete: (p: AlbumPhoto) => void
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Only the photo you are looking at downloads its full image when this phone has none (spec 0022, AC-7); its neighbours use what is here. */
function Slide({ photo, near, current, alt }: { photo: AlbumPhoto; near: boolean; current: boolean; alt: string }) {
  const [blob, setBlob] = React.useState<Blob | null>(null)
  React.useEffect(() => {
    if (!near) return setBlob(null)
    let live = true
    void (current ? ensureFull(photo.id) : getFull(photo.id)).then((b) => live && setBlob(b))
    return () => {
      live = false
    }
  }, [near, current, photo.id])
  const full = useBlobUrl(blob)
  const thumb = useBlobUrl(photo.thumb, near)
  const src = full ?? thumb
  return (
    <div className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center">
      {src && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          className={cn('max-h-full max-w-full object-contain', !full && 'blur-sm')}
        />
      )}
    </div>
  )
}

export function PhotoViewer({
  photos,
  currentId,
  metaOf,
  onChangeId,
  onClose,
  onFavorite,
  onCaption,
  onMove,
  onAttach,
  onCover,
  onShare,
  onDelete,
}: ViewerProps) {
  const trackRef = React.useRef<HTMLDivElement>(null)
  const index = Math.max(
    0,
    photos.findIndex((p) => p.id === currentId),
  )
  const photo = photos[index]!
  const meta = metaOf(photo)
  const startRef = React.useRef<{ x: number; y: number } | null>(null)
  const canShare = React.useMemo(canShareFiles, [])

  // Open on the chosen photo, then let the track lead.
  React.useLayoutEffect(() => {
    const el = trackRef.current
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: 'instant' })
    // Only on first show.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = trackRef.current
    if (!el || !el.clientWidth) return
    const i = Math.round(el.scrollLeft / el.clientWidth)
    const next = photos[i]
    if (next && next.id !== currentId) onChangeId(next.id)
  }

  const go = (delta: number) => {
    const el = trackRef.current
    if (!el) return
    const i = Math.min(photos.length - 1, Math.max(0, index + delta))
    el.scrollTo({ left: i * el.clientWidth, behavior: reducedMotion() ? 'instant' : 'smooth' })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest('[role="menu"]')) return
    if (e.key === 'ArrowRight') go(1)
    else if (e.key === 'ArrowLeft') go(-1)
  }

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    startRef.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = startRef.current
    const t = e.changedTouches[0]
    startRef.current = null
    if (!s || !t) return
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01
    if (!zoomed && t.clientY - s.y > 110 && Math.abs(t.clientX - s.x) < 60) onClose()
  }

  const iconButton = 'text-on-cover hover:bg-on-cover/15'
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          className="fixed inset-0 z-50 flex flex-col bg-scrim text-on-cover outline-none"
        >
          <DialogPrimitive.Title className="sr-only">
            Photo {index + 1} of {photos.length}. {meta.dayText}
          </DialogPrimitive.Title>
          <div className="flex items-center justify-between gap-2 px-2 pt-[calc(env(safe-area-inset-top)+0.5rem)]">
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close" className={iconButton}>
                <X aria-hidden />
              </Button>
            </DialogPrimitive.Close>
            <p className="text-body font-medium" aria-live="polite">
              {index + 1} of {photos.length}
            </p>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More actions" className={iconButton}>
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onMove(photo)}>
                  <CalendarDays aria-hidden />
                  Move to another day
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onAttach(photo)}>
                  <Link2 aria-hidden />
                  Attach to an item or booking
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onCover(photo, !meta.isCover)}>
                  <ImageIcon aria-hidden />
                  {meta.isCover ? 'Remove album cover' : 'Use as album cover'}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => onDelete(photo)}>
                  <Trash2 aria-hidden />
                  Delete photo
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div
            ref={trackRef}
            onScroll={onScroll}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ touchAction: 'pan-x pinch-zoom' }}
          >
            {photos.map((p, i) => (
              <Slide
                key={p.id}
                photo={p}
                near={Math.abs(i - index) <= 1}
                current={i === index}
                alt={p.caption || `Photo from ${metaOf(p).dayText}`}
              />
            ))}
          </div>

          <div className="flex flex-col gap-2 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
            {photo.caption && <p className="text-body text-pretty">{photo.caption}</p>}
            <p className="text-body-sm text-on-cover/80">
              {meta.dayText}
              {meta.linkText && ` · ${meta.linkText}`}
              {meta.isCover && ' · Album cover'}
              {` · ${backupLabel(photo)}`}
            </p>
            <div className="flex items-center justify-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label={photo.favorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={photo.favorite}
                className={iconButton}
                onClick={() => onFavorite(photo)}
              >
                <Heart className={cn(photo.favorite && 'fill-current')} aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={photo.caption ? 'Edit caption' : 'Add a caption'}
                className={iconButton}
                onClick={() => onCaption(photo)}
              >
                <Pencil aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={canShare ? 'Share' : 'Save a copy'}
                className={iconButton}
                onClick={() => onShare(photo)}
              >
                {canShare ? <Share2 aria-hidden /> : <Download aria-hidden />}
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
