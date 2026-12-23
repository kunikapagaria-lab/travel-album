import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeft, ImagePlus, X } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { DateRangeCalendar } from '@/components/date-range-calendar'
import { PhotoFade } from '@/components/photo-fade'
import { PlaceSearch } from '@/components/place-search'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { coverSrc, coverTransitionName, placeImage } from '@/lib/cover-image'
import type { DayRange } from '@/lib/date-range'
import '@/components/trip-deck/trip-deck.css'
import '@/components/new-trip.css'
import { setOwnCover } from '@/lib/album'
import { DEVICE_SAVE_FAILED, DeviceStorageError, useUserId } from '@/lib/device-db'
import { usePhotoPicker } from '@/lib/photo-picker'
import { STACK_MESSAGES, usePhotoStack } from '@/lib/place-photos'
import { countriesQuery, searchIndexQuery, shortPlace } from '@/lib/places'
import { useForceDarkChrome } from '@/lib/theme'
import { errorText, useCreateTrip, useOtherTrips } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { DEFAULT_CURRENCY } from '../../../../shared/currency'
import { LIMITS } from '../../../../shared/limits'
import { photoUrl } from '../../../../shared/schema/photo'
import { formatDayRange } from '../../../../shared/time'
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
/** A block's turn in the entrance. */
const turn = (i: number) => ({ '--i': i }) as React.CSSProperties

/**
 * A new trip on one page (spec 0008, redesigned): the name, the trip's photo
 * card, places by search and the days on a calendar, as glass over a blurred
 * backdrop that takes on the photo's colours, like the Trips deck. Currency
 * starts as INR. The back arrow returns to the page you came from; leaving
 * discards what you entered.
 */
function NewTripPage() {
  useForceDarkChrome()
  const router = useRouter()
  const navigate = useNavigate()
  const userId = useUserId()
  const create = useCreateTrip()
  const otherTrips = useOtherTrips()

  const [tripId] = React.useState(() => uuidv7())
  const [fallbackCover] = React.useState(randomCover)
  const [places, setPlaces] = React.useState<string[]>([])
  const [dates, setDates] = React.useState<DayRange>({ start: '', end: '' })
  const [pickedPhoto, setPickedPhoto] = React.useState<string | null>(null)
  // Your own photo goes into the trip album as its cover; it is saved under the new trip's id once the trip exists.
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
  const shown = showingOwn ? { src: ownPhoto.url, srcSet: undefined } : photo ? coverSrc(placeImage(photo)!) : null
  const wash = showingOwn ? ownPhoto.url : photo ? photoUrl(photo.baseUrl, 480) : null
  const summary = [
    places.map(shortPlace).join(' · '),
    dates.start && formatDayRange(dates.start, dates.end || dates.start),
  ]
    .filter(Boolean)
    .join('  |  ')
  const note = showingOwn
    ? 'Your own photo is saved to your album and your devices.'
    : places.length === 0
      ? null
      : status === 'loading'
        ? 'Finding photos'
        : status !== 'ok'
          ? STACK_MESSAGES[status]
          : photo && `Photo by ${photo.credit.name}`

  const add = (place: string) => {
    setError(null)
    setPlaces((old) =>
      old.length >= LIMITS.destinations || old.some((p) => p.toLowerCase() === place.toLowerCase())
        ? old
        : [...old, place],
    )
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
          await setOwnCover(
            userId,
            { id, name: parsed.data.name, startDay: parsed.data.startDay, endDay: parsed.data.endDay },
            ownPhoto.file,
          )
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
    <main id="main" className="nt-page dark relative min-h-dvh text-on-cover">
      <div className="deck-backdrop" aria-hidden>
        <PhotoFade src={wash} className="nt-wash" />
      </div>

      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        className="mx-auto flex max-w-md flex-col gap-5 px-5 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+5.25rem)] text-sm lg:grid lg:max-w-4xl lg:grid-cols-2 lg:items-start lg:gap-x-10"
      >
        <header className="relative flex min-h-11 items-center justify-center lg:col-span-2">
          <button type="button" aria-label="Back" onClick={back} className="nt-glass nt-round absolute left-0">
            <ArrowLeft aria-hidden className="size-5" strokeWidth={1.5} />
          </button>
          <h1 className="text-label text-on-cover/70">New trip</h1>
        </header>

        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
          <div className="nt-rise flex flex-col items-center gap-1 text-center" style={turn(0)}>
            <input
              value={name}
              maxLength={120}
              autoComplete="off"
              aria-label="Trip name"
              placeholder="Name your trip"
              onChange={(e) => setTypedName(e.target.value)}
              className="nt-name"
            />
            {summary && (
              <p key={summary} className="nt-summary text-xs break-words text-on-cover/65">
                {summary}
              </p>
            )}
          </div>

          <section aria-label="Photo" className="nt-rise flex min-w-0 flex-col gap-3" style={turn(1)}>
            {/* The cover grows from this card into the new trip (AC-10). */}
            <button
              type="button"
              aria-label="Use your own photo"
              onClick={pickOwn}
              className="nt-card"
              data-loading={(!shown && places.length > 0 && status === 'loading') || undefined}
              style={{ viewTransitionName: coverTransitionName(tripId) }}
            >
              <PhotoFade src={shown?.src ?? null} srcSet={shown?.srcSet} sizes="13rem" className="nt-photo" />
              {!shown && (
                <span className="nt-empty">
                  <span>
                    <ImagePlus aria-hidden className="size-6" strokeWidth={1.5} />
                  </span>
                </span>
              )}
            </button>

            {(photos.length > 0 || ownPhoto) && (
              <ul className="scrollbar-none flex gap-2.5 overflow-x-auto px-1 py-1.5 [justify-content:safe_center]">
                <li className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={showingOwn}
                    aria-label="Use your own photo"
                    onClick={() => (ownPhoto && !showingOwn ? setUseOwn(true) : pickOwn())}
                    className="nt-thumb nt-thumb-own"
                  >
                    {ownPhoto ? (
                      <img src={ownPhoto.url} alt="" className="absolute inset-0 size-full object-cover" />
                    ) : (
                      <ImagePlus aria-hidden className="size-4" />
                    )}
                  </button>
                </li>
                {photos.map((p, i) => (
                  <li key={p.photoId} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={!showingOwn && p.photoId === photo?.photoId}
                      aria-label={`Photo ${i + 1} of ${shortPlace(p.place)}`}
                      onClick={() => {
                        setPickedPhoto(p.photoId)
                        setUseOwn(false)
                      }}
                      className="nt-thumb"
                      style={{
                        backgroundColor: p.color,
                        backgroundImage: `url("${photoUrl(p.baseUrl, 192, 1)}")`,
                        animationDelay: `${i * 45}ms`,
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="text-center text-xs text-on-cover/60 empty:hidden" aria-live="polite">
              {note}
            </p>
            {picker}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="new-where" className="nt-rise flex flex-col gap-3" style={turn(2)}>
            <h2 id="new-where" className={cn(LABEL, 'px-2')}>
              Where
            </h2>
            <PlaceSearch onPick={add} disabled={full} />
            {places.length > 0 && (
              <ol aria-label="Your places" className="flex flex-wrap gap-1.5">
                {places.map((p) => (
                  <li key={p} className="nt-chip flex items-center rounded-full pl-3">
                    <span className="text-xs">{p}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${p}`}
                      onClick={() => setPlaces((old) => old.filter((x) => x !== p))}
                      className="grid size-8 place-items-center rounded-full"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {full && <p className="text-xs">That's the most a trip can hold ({LIMITS.destinations} places).</p>}
          </section>

          <section aria-labelledby="new-when" className="nt-rise flex flex-col gap-3" style={turn(3)}>
            <h2 id="new-when" className={cn(LABEL, 'px-2')}>
              When
            </h2>
            <div className="nt-glass nt-panel p-3">
              <DateRangeCalendar
                value={dates}
                others={otherTrips}
                onRefuse={setError}
                onChange={(r) => {
                  setError(null)
                  setDates(r)
                }}
              />
            </div>
          </section>
        </div>

        <div className="nt-bar fixed inset-x-0 bottom-0 z-30 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <div className="nt-rise mx-auto flex max-w-md flex-col gap-2" style={turn(4)}>
            {error && <FormMessage>{error}</FormMessage>}
            <Button
              type="submit"
              variant="ghost"
              loading={create.isPending}
              data-ready={(places.length > 0 && !!dates.start) || undefined}
              className="nt-glass nt-create h-13 w-full text-body text-on-cover"
            >
              Create trip
            </Button>
          </div>
        </div>
      </form>
    </main>
  )
}
