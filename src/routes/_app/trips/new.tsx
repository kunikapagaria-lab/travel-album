import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, ImagePlus, X } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { DateRangeCalendar } from '@/components/date-range-calendar'
import { Cover } from '@/components/cover'
import { PlaceSearch } from '@/components/place-search'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { coverTransitionName } from '@/lib/cover-image'
import type { DayRange } from '@/lib/date-range'
import { DEVICE_SAVE_FAILED, DeviceStorageError, saveDeviceCover, useUserId } from '@/lib/device-db'
import { usePhotoPicker } from '@/lib/photo-picker'
import { STACK_MESSAGES, usePhotoStack } from '@/lib/place-photos'
import { countriesQuery, searchIndexQuery, shortPlace } from '@/lib/places'
import { useForceDarkChrome } from '@/lib/theme'
import { errorText, useCreateTrip } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { DEFAULT_CURRENCY } from '../../../../shared/currency'
import { LIMITS } from '../../../../shared/limits'
import { photoUrl } from '../../../../shared/schema/photo'
import { COVER_PRESETS } from '../../../../shared/schema/trip'
import { createTripInput, type CreatedTripView } from '../../../../shared/schema/trip-api'

export const Route = createFileRoute('/_app/trips/new')({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(countriesQuery)
    void context.queryClient.prefetchQuery(searchIndexQuery)
  },
  component: NewTripPage,
})

const randomCover = () => COVER_PRESETS[Math.floor(Math.random() * COVER_PRESETS.length)]!

const LABEL = 'text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-on-cover/60'

/**
 * A new trip on one page (spec 0008, redesigned): the name, places by search,
 * the days on a calendar and the trip's photo, over a soft gradient. Currency
 * starts as INR. The back
 * arrow returns to the page you came from; leaving discards what you entered.
 */
function NewTripPage() {
  useForceDarkChrome()
  const router = useRouter()
  const navigate = useNavigate()
  const userId = useUserId()
  const create = useCreateTrip()

  const [tripId] = React.useState(() => uuidv7())
  const [fallbackCover] = React.useState(randomCover)
  const [places, setPlaces] = React.useState<string[]>([])
  const [dates, setDates] = React.useState<DayRange>({ start: '', end: '' })
  const [pickedPhoto, setPickedPhoto] = React.useState<string | null>(null)
  // Your own photo stays on this device; it is saved under the new trip's id once the trip exists.
  const [ownPhoto, setOwnPhoto] = React.useState<{ file: File; url: string } | null>(null)
  const [useOwn, setUseOwn] = React.useState(false)
  // Until you type one, the name follows the first place.
  const [typedName, setTypedName] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(
    () => () => {
      if (ownPhoto) URL.revokeObjectURL(ownPhoto.url)
    },
    [ownPhoto],
  )
  const [pickOwn, picker] = usePhotoPicker((file) => {
    setOwnPhoto({ file, url: URL.createObjectURL(file) })
    setUseOwn(true)
  })

  const { photos, status } = usePhotoStack(places)
  const photo = photos.find((p) => p.photoId === pickedPhoto) ?? photos[0] ?? null
  const showingOwn = useOwn && !!ownPhoto
  const name = typedName ?? (places[0] ? shortPlace(places[0]) : '')
  const full = places.length >= LIMITS.destinations

  const add = (place: string) => {
    setError(null)
    setPlaces((old) => (old.length >= LIMITS.destinations || old.some((p) => p.toLowerCase() === place.toLowerCase()) ? old : [...old, place]))
  }

  const back = () => {
    if (router.history.length > 1) router.history.back()
    else void navigate({ to: '/trips' })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (places.length === 0) return setError('Search for a place and add it first')
    if (!dates.start) return setError('Pick your dates on the calendar')
    const parsed = createTripInput.safeParse({
      id: tripId,
      name,
      destinations: places,
      startDay: dates.start,
      endDay: dates.end || dates.start,
      cover: fallbackCover,
      currency: DEFAULT_CURRENCY,
      ...(photo ? { coverPhoto: { place: photo.place, photoId: photo.photoId } } : {}),
    })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the details')
    try {
      // Offline the trip waits for a signal (spec 0011): it is already on home under its own id.
      const view = (await create.mutateAsync(parsed.data)) as CreatedTripView | undefined
      const id = view?.id ?? parsed.data.id
      if (view?.coverPhotoDropped && !showingOwn) toast("Couldn't keep that photo. The colour cover is used for now.")
      if (showingOwn && userId) {
        try {
          await saveDeviceCover(userId, id, ownPhoto.file)
        } catch (err) {
          toast(err instanceof DeviceStorageError ? err.message : DEVICE_SAVE_FAILED)
        }
      }
      await navigate({ to: '/trips/$tripId', params: { tripId: id }, replace: true, viewTransition: true })
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <main id="main" className="dark relative isolate min-h-dvh text-on-cover">
      {/* A soft dusk gradient, the same family as the trip covers; no photo behind the form. */}
      <Cover cover="dusk" className="!fixed inset-0 -z-10" style={{ viewTransitionName: coverTransitionName(tripId) }} />

      <form noValidate onSubmit={(e) => void submit(e)} className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-28 text-sm">
        <header className="flex min-h-11 items-center gap-2">
          <Button type="button" size="icon" variant="ghost" aria-label="Back" onClick={back} className="-ml-2 size-10 border border-on-cover/20 bg-on-cover/10 text-on-cover backdrop-blur-xl hover:bg-on-cover/20">
            <ArrowLeft aria-hidden className="size-4" />
          </Button>
          <h1 className="text-sm font-semibold">New trip</h1>
        </header>

        <label className="flex flex-col gap-1">
          <span className={LABEL}>Trip name</span>
          <input
            value={name}
            maxLength={120}
            autoComplete="off"
            placeholder="Name your trip"
            onChange={(e) => setTypedName(e.target.value)}
            className="h-10 w-full border-b border-on-cover/30 bg-transparent font-display text-2xl text-on-cover outline-none placeholder:text-on-cover/40 focus:border-on-cover"
          />
        </label>

        <section aria-labelledby="new-where" className="flex flex-col gap-2">
          <h2 id="new-where" className={LABEL}>
            Where
          </h2>
          <PlaceSearch onPick={add} disabled={full} />
          {places.length > 0 && (
            <ol aria-label="Your places" className="flex flex-wrap gap-1.5">
              {places.map((p) => (
                <li key={p} className="flex items-center rounded-full bg-on-cover/15 pl-3 backdrop-blur-xl">
                  <span className="text-xs">{p}</span>
                  <button type="button" aria-label={`Remove ${p}`} onClick={() => setPlaces((old) => old.filter((x) => x !== p))} className="grid size-8 place-items-center rounded-full">
                    <X aria-hidden className="size-3.5" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {full && <p className="text-xs">That's the most a trip can hold ({LIMITS.destinations} places).</p>}
        </section>

        <section aria-labelledby="new-when" className="flex flex-col gap-1">
          <h2 id="new-when" className={LABEL}>
            When
          </h2>
          <DateRangeCalendar
            value={dates}
            onChange={(r) => {
              setError(null)
              setDates(r)
            }}
          />
        </section>

        <section aria-labelledby="new-photo" className="flex flex-col gap-2">
          <h2 id="new-photo" className={LABEL}>
            Photo
          </h2>
          <ul className="scrollbar-none flex gap-2 overflow-x-auto py-0.5">
            <li className="shrink-0">
              <button
                type="button"
                aria-pressed={showingOwn}
                aria-label="Use your own photo"
                onClick={() => (ownPhoto && !showingOwn ? setUseOwn(true) : pickOwn())}
                className={cn('relative grid size-16 place-items-center overflow-hidden rounded-md bg-on-cover/10 backdrop-blur-xl', showingOwn && 'ring-2 ring-on-cover')}
              >
                {ownPhoto ? <img src={ownPhoto.url} alt="" className="absolute inset-0 size-full object-cover" /> : <ImagePlus aria-hidden className="size-4" />}
              </button>
            </li>
            {photos.map((p, i) => {
              const on = !showingOwn && p.photoId === photo?.photoId
              return (
                <li key={p.photoId} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={`Photo ${i + 1} of ${shortPlace(p.place)}`}
                    onClick={() => {
                      setPickedPhoto(p.photoId)
                      setUseOwn(false)
                    }}
                    className={cn('block size-16 rounded-md bg-cover bg-center', on ? 'ring-2 ring-on-cover' : 'opacity-70')}
                    style={{ backgroundColor: p.color, backgroundImage: `url("${photoUrl(p.baseUrl, 192, 1)}")` }}
                  />
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-on-cover/60">
            {places.length === 0
              ? 'Add a place to see its photos.'
              : status === 'loading'
                ? 'Finding photos'
                : status !== 'ok'
                  ? STACK_MESSAGES[status]
                  : showingOwn
                    ? 'Your own photo stays on this device.'
                    : photo && `Photo by ${photo.credit.name}`}
          </p>
          {picker}
        </section>

        <div className="fixed inset-x-0 bottom-0 z-30 px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] backdrop-blur-md">
          <div className="mx-auto flex max-w-md flex-col gap-2">
            {error && <FormMessage>{error}</FormMessage>}
            <Button type="submit" variant="ghost" loading={create.isPending} className="h-11 w-full border border-on-cover/30 bg-on-cover/15 text-sm text-on-cover backdrop-blur-xl hover:bg-on-cover/25">
              Create trip
            </Button>
          </div>
        </div>
      </form>
    </main>
  )
}
