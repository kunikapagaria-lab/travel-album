import { ChevronRight, ImageMinus, ImagePlus, Images, Smartphone } from 'lucide-react'
import * as React from 'react'
import { Cover } from '@/components/cover'
import { ListGroup, ListRow } from '@/components/list-row'
import { PhotoStack } from '@/components/photo-stack'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { removeOwnCover, setOwnCover } from '@/lib/album'
import { useTripCover } from '@/lib/cover-image'
import { DEVICE_SAVE_FAILED, DeviceStorageError, useDeviceCoverUrl, useUserId } from '@/lib/device-db'
import { useOnline } from '@/lib/hooks'
import { usePhotoStack } from '@/lib/place-photos'
import { usePhotoPicker } from '@/lib/photo-picker'
import { errorText, OFFLINE_SAVE, useUpdateTrip } from '@/lib/trips'
import type { TripView } from '../../shared/schema/trip-api'

/**
 * The trip's Cover section (spec 0008, AC-13, AC-14): choose a place photo
 * for the whole group from the trip's places, or remove it to go back to the
 * gradient. Any member may change it.
 */
export function CoverSheet({
  trip,
  open,
  onOpenChange,
}: {
  trip: TripView
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [view, setView] = React.useState<'menu' | 'stack'>('menu')
  const change = (next: boolean) => {
    // Always open on the menu next time.
    if (!next) setView('menu')
    onOpenChange(next)
  }
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={change}
      title={view === 'menu' ? 'Cover' : 'Choose a place photo'}
      description={
        view === 'menu'
          ? 'Everyone in the trip sees the same place photo. Without one, the colour cover shows.'
          : `Photos of ${trip.destinations.join(', ')}. Swipe or use the arrows.`
      }
    >
      {view === 'menu' ? (
        <CoverMenu trip={trip} onChoose={() => setView('stack')} onDone={() => change(false)} />
      ) : (
        <CoverStack trip={trip} onBack={() => setView('menu')} onDone={() => change(false)} />
      )}
    </ResponsiveSheet>
  )
}

function CoverMenu({ trip, onChoose, onDone }: { trip: TripView; onChoose: () => void; onDone: () => void }) {
  const update = useUpdateTrip(trip.id)
  const online = useOnline()
  const image = useTripCover(trip.id, trip.coverPhoto)
  const noPlaces = trip.destinations.length === 0
  const userId = useUserId()
  const mine = useDeviceCoverUrl(trip.id)
  const [busy, setBusy] = React.useState(false)
  const [pickOwn, picker] = usePhotoPicker(async (file) => {
    if (!userId) return
    setBusy(true)
    try {
      const where = await setOwnCover(userId, trip, file)
      toast(
        where === 'album'
          ? 'Your photo is in your album and on all your devices'
          : 'Your cloud space is full, so your photo stays on this device',
      )
      onDone()
    } catch (e) {
      toast(e instanceof DeviceStorageError ? e.message : DEVICE_SAVE_FAILED)
    } finally {
      setBusy(false)
    }
  })
  const removeMine = async () => {
    if (!userId) return
    await removeOwnCover(userId, trip).catch(() => undefined)
    toast('Your photo is removed from the cover')
    onDone()
  }

  const removePlacePhoto = async () => {
    try {
      await update.mutateAsync({ coverPhoto: null })
      toast('Place photo removed')
      onDone()
    } catch (e) {
      toast(errorText(e))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Cover cover={trip.cover} image={image} sizes="34rem" className="flex aspect-[16/9] items-end rounded-lg p-4">
        <span className="text-display-sm">{trip.name}</span>
      </Cover>
      {!online && <p className="text-body-sm text-muted-foreground">{OFFLINE_SAVE}</p>}
      <ListGroup>
        <ListRow
          asChild
          icon={Images}
          title="Choose a place photo"
          meta={noPlaces ? 'Add a place in Trip details first' : `From ${trip.destinations.join(', ')}`}
          trailing={<ChevronRight className="size-5" aria-hidden />}
        >
          <button type="button" disabled={noPlaces || !online} onClick={onChoose} className="disabled:opacity-50" />
        </ListRow>
        <ListRow
          asChild
          icon={mine ? Smartphone : ImagePlus}
          title="Use my own photo"
          meta="Saved to your album and your other devices, just for you. Companions keep the place photo."
        >
          <button type="button" disabled={busy || !userId} onClick={pickOwn} className="disabled:opacity-50" />
        </ListRow>
        {mine && (
          <ListRow
            asChild
            icon={ImageMinus}
            title="Remove my photo"
            meta="Back to the place photo. The photo stays in your album"
          >
            <button type="button" onClick={() => void removeMine()} />
          </ListRow>
        )}
        {trip.coverPhoto && (
          <ListRow asChild icon={ImageMinus} title="Remove place photo" meta="Back to the colour cover, for everyone">
            <button
              type="button"
              disabled={!online || update.isPending}
              onClick={() => void removePlacePhoto()}
              className="disabled:opacity-50"
            />
          </ListRow>
        )}
      </ListGroup>
      {picker}
    </div>
  )
}

function CoverStack({ trip, onBack, onDone }: { trip: TripView; onBack: () => void; onDone: () => void }) {
  const { photos, status } = usePhotoStack(trip.destinations)
  const [index, setIndex] = React.useState(0)
  const update = useUpdateTrip(trip.id)
  const online = useOnline()
  const chosen = photos[index] ?? null

  const use = async () => {
    if (!chosen) return
    try {
      await update.mutateAsync({ coverPhoto: { place: chosen.place, photoId: chosen.photoId } })
      toast('Cover photo set for everyone')
      onDone()
    } catch (e) {
      toast(errorText(e))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PhotoStack photos={photos} status={status} index={index} onIndexChange={setIndex} fallbackCover={trip.cover} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button disabled={!chosen || !online} loading={update.isPending} onClick={() => void use()}>
          Use this photo
        </Button>
      </div>
    </div>
  )
}
