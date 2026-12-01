import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, ChevronRight, CornerDownRight, ImagePlus, Plus, Search, X } from 'lucide-react'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { FormMessage } from '@/components/auth-layout'
import { DateField } from '@/components/date-field'
import { DestinationWheel, type WheelItem } from '@/components/destination-wheel'
import { PhotoBackdrop, GlassPanel } from '@/components/photo-backdrop'
import { PhotoCredit } from '@/components/photo-credit'
import { PhotoStack } from '@/components/photo-stack'
import { PlaceSearchSheet } from '@/components/place-search-sheet'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from '@/components/ui/sonner'
import { coverTransitionName, placeImage } from '@/lib/cover-image'
import { DEVICE_SAVE_FAILED, DeviceStorageError, saveDeviceCover, useUserId } from '@/lib/device-db'
import { usePhotoPicker } from '@/lib/photo-picker'
import { usePhotoStack, useTopPlacePhoto } from '@/lib/place-photos'
import { countriesQuery, HOME_COUNTRY, placeLabel, shortPlace, statesQuery, type Country } from '@/lib/places'
import { useForceDarkChrome } from '@/lib/theme'
import { recentPlaces } from '@/lib/trip-home'
import { errorText, tripsQuery, useCreateTrip } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CURRENCIES, DEFAULT_CURRENCY, type Currency } from '../../../../shared/currency'
import { LIMITS } from '../../../../shared/limits'
import { photoUrl, type CoverPhoto } from '../../../../shared/schema/photo'
import { COVER_PRESETS } from '../../../../shared/schema/trip'
import { createTripInput, type CreatedTripView } from '../../../../shared/schema/trip-api'

const STEPS = ['wheel', 'photo', 'details'] as const
type Step = (typeof STEPS)[number]

export const Route = createFileRoute('/_app/trips/new')({
  validateSearch: (search: Record<string, unknown>): { step?: Step } =>
    STEPS.includes(search.step as Step) && search.step !== 'wheel' ? { step: search.step as Step } : {},
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(countriesQuery)
    void context.queryClient.prefetchQuery(tripsQuery)
  },
  component: NewTripPage,
})

/** The wheel rests this long on a name before its photo loads (AC-18). */
const REST_MS = 300

const randomCover = () => COVER_PRESETS[Math.floor(Math.random() * COVER_PRESETS.length)]!

/**
 * A new trip (spec 0008, AC-15 to AC-22): turn the wheel to pick places, pick
 * a cover photo from the stack, then name the trip and set the dates. The
 * step lives in the URL, so Back moves one step back; leaving discards it.
 */
function NewTripPage() {
  useForceDarkChrome()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const [places, setPlaces] = React.useState<string[]>([])
  const [chosen, setChosen] = React.useState<CoverPhoto | null>(null)
  // Your own photo stays on this device; it is saved under the new trip's id once the trip exists.
  const [ownPhoto, setOwnPhoto] = React.useState<{ file: File; url: string } | null>(null)
  React.useEffect(() => () => {
    if (ownPhoto) URL.revokeObjectURL(ownPhoto.url)
  }, [ownPhoto])
  const [fallbackCover] = React.useState(randomCover)
  const [tripId] = React.useState(() => uuidv7())

  // A reload or a deep link past the wheel with nothing picked starts over (AC-22).
  const step: Step = places.length === 0 ? 'wheel' : (search.step ?? 'wheel')
  const goTo = (next: Step) => void navigate({ to: '/trips/new', search: next === 'wheel' ? {} : { step: next } })

  const add = (place: string) =>
    setPlaces((old) => {
      if (old.length >= LIMITS.destinations || old.some((p) => p.toLowerCase() === place.toLowerCase())) return old
      return [...old, place]
    })
  const remove = (place: string) => setPlaces((old) => old.filter((p) => p !== place))

  return (
    <main id="main" className="dark relative isolate min-h-dvh text-on-cover">
      {step === 'wheel' && (
        <WheelStep places={places} fallbackCover={fallbackCover} onAdd={add} onRemove={remove} onNext={() => goTo('photo')} />
      )}
      {step === 'photo' && (
        <PhotoStep
          places={places}
          fallbackCover={fallbackCover}
          chosen={chosen}
          onBack={() => goTo('wheel')}
          onChoose={(photo) => {
            setChosen(photo)
            setOwnPhoto(null)
            goTo('details')
          }}
          onChooseOwn={(file, groupPhoto) => {
            setChosen(groupPhoto)
            setOwnPhoto({ file, url: URL.createObjectURL(file) })
            goTo('details')
          }}
        />
      )}
      {step === 'details' && (
        <DetailsStep
          tripId={tripId}
          places={places}
          fallbackCover={fallbackCover}
          photo={chosen}
          ownPhoto={ownPhoto}
          onBack={() => goTo('photo')}
        />
      )}
    </main>
  )
}

/** Top bar shared by every step: back or close on the left, a small label, extras on the right. */
function StepBar({ left, label, right }: { left: React.ReactNode; label: string; right?: React.ReactNode }) {
  return (
    <div className="on-cover flex min-h-11 items-center gap-2 px-gutter pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      {left}
      <p className="flex-1 text-label text-on-cover/90">{label}</p>
      {right}
    </div>
  )
}

const ICON_ON_PHOTO = 'bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50'

// ─── Step 1: the wheel ────────────────────────────────────────────────────────

function WheelStep({
  places,
  fallbackCover,
  onAdd,
  onRemove,
  onNext,
}: {
  places: string[]
  fallbackCover: string
  onAdd: (place: string) => void
  onRemove: (place: string) => void
  onNext: () => void
}) {
  const countries = useQuery(countriesQuery)
  const trips = useQuery(tripsQuery)
  const [country, setCountry] = React.useState<Country | null>(null)
  const [returnTo, setReturnTo] = React.useState<string | null>(null)
  const states = useQuery({ ...statesQuery(country?.code ?? ''), enabled: !!country })
  const [searching, setSearching] = React.useState<string | null>(null)
  const [centred, setCentred] = React.useState<string | null>(null)
  const [rested, setRested] = React.useState<string | null>(null)
  const recent = recentPlaces(trips.data ?? []).filter((p) => !places.includes(p))
  const full = places.length >= LIMITS.destinations

  const list = React.useMemo(() => countries.data ?? [], [countries.data])
  const items: WheelItem[] = React.useMemo(
    () => (country ? (states.data ?? []).map((s) => ({ key: s, label: s })) : list.map((c) => ({ key: c.code, label: c.name }))),
    [country, states.data, list],
  )
  const initialIndex = country
    ? 0
    : Math.max(0, list.findIndex((c) => c.code === (returnTo ?? HOME_COUNTRY)))

  const placeAt = React.useCallback(
    (i: number): string | null => {
      if (country) {
        const s = states.data?.[i]
        return s ? placeLabel(s, country.name) : null
      }
      return list[i]?.name ?? null
    },
    [country, states.data, list],
  )

  // The background follows the wheel once it rests on a name (AC-18).
  React.useEffect(() => {
    if (!centred) return
    const t = window.setTimeout(() => setRested(centred), REST_MS)
    return () => window.clearTimeout(t)
  }, [centred])
  const { photo } = useTopPlacePhoto(rested)

  const activate = (i: number) => {
    if (!country) {
      const c = list[i]
      if (!c) return
      if (c.hasStates) {
        setCountry(c)
        setCentred(null)
      } else if (!full) onAdd(c.name)
      return
    }
    const place = placeAt(i)
    if (place && !full) onAdd(place)
  }

  const zoomOut = () => {
    setReturnTo(country?.code ?? null)
    setCountry(null)
    setCentred(null)
  }

  const centredCountry = !country ? list.find((c) => c.name === centred) : null
  const ready = country ? states.isSuccess : countries.isSuccess

  return (
    <div className="flex min-h-dvh flex-col">
      <PhotoBackdrop cover={fallbackCover} image={placeImage(photo)} />
      <StepBar
        left={
          <Button asChild size="icon" variant="ghost" className={ICON_ON_PHOTO}>
            <Link to="/trips" aria-label="Close">
              <X aria-hidden />
            </Link>
          </Button>
        }
        label="Select a place"
        right={
          <Button size="icon" variant="ghost" className={ICON_ON_PHOTO} aria-label="Search places" onClick={() => setSearching('')}>
            <Search aria-hidden />
          </Button>
        }
      />

      <div className="on-cover flex flex-col gap-3 px-gutter pt-4">
        <h1 className="max-w-[12ch] text-display text-balance">Choose your destination</h1>
        <nav aria-label="Where you are on the wheel" className="flex min-h-11 items-center gap-1 text-label">
          {country ? (
            <>
              <button type="button" onClick={zoomOut} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm underline underline-offset-4">
                <ArrowLeft aria-hidden className="size-4" />
                World
              </button>
              <ChevronRight aria-hidden className="size-4 opacity-70" />
              <span aria-current="location">{country.name}</span>
            </>
          ) : (
            <span aria-current="location">World</span>
          )}
        </nav>
        {!country && recent.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-label text-on-cover/80">Recent</p>
            <ul className="scrollbar-none mx-bleed flex gap-2 overflow-x-auto px-gutter">
              {recent.map((p) => (
                <li key={p} className="shrink-0">
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => onAdd(p)}
                    className="press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-on-cover/30 bg-scrim/30 px-4 text-body-sm backdrop-blur-sm hover:bg-scrim/50 disabled:opacity-50"
                  >
                    <Plus aria-hidden className="size-4" />
                    {shortPlace(p)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="on-cover relative flex min-h-72 flex-1 items-stretch py-2">
        {ready ? (
          <DestinationWheel
            key={country?.code ?? 'world'}
            items={items}
            initialIndex={initialIndex}
            size={country ? 'small' : 'large'}
            label={country ? `States of ${country.name}` : 'Countries'}
            onCenterChange={(i) => setCentred(placeAt(i))}
            onActivate={activate}
            onType={(k) => setSearching(k)}
            className="w-full flex-1"
          />
        ) : (
          <p role="status" className="self-center px-gutter text-body text-on-cover/80">
            {countries.isError || states.isError ? "Couldn't load places. Check your connection." : 'Loading places'}
          </p>
        )}
        {centred && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex px-gutter flex-col items-end gap-2">
            {centredCountry?.hasStates && (
              <p className="text-body-sm text-on-cover/80">Tap the name to see its states</p>
            )}
            <Button
              variant="cream"
              className="pointer-events-auto text-label tracking-[0.06em]"
              disabled={full || places.includes(centred)}
              onClick={() => onAdd(centred)}
            >
              <Plus aria-hidden className="size-4" />
              {places.includes(centred) ? 'Added' : `Add ${shortPlace(centred)}`}
            </Button>
          </div>
        )}
      </div>

      <div className="on-cover flex flex-col gap-3 px-gutter pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <PlaceChips places={places} onRemove={onRemove} />
        {full && <p className="text-body-sm">That's the most a trip can hold ({LIMITS.destinations} places).</p>}
        <div className="flex items-end justify-between gap-3">
          <PhotoCredit credit={photo?.credit} />
          <Button variant="cream" className="ml-auto text-label tracking-[0.06em]" disabled={places.length === 0} onClick={onNext}>
            <CornerDownRight aria-hidden className="size-4" />
            Next
          </Button>
        </div>
      </div>

      <PlaceSearchSheet
        open={searching !== null}
        initialText={searching ?? ''}
        onOpenChange={(open) => !open && setSearching(null)}
        countries={list}
        onPick={(place) => {
          onAdd(place)
          setSearching(null)
        }}
      />
    </div>
  )
}

/** The places picked so far, in route order, each with its photo (AC-19). */
function PlaceChips({ places, onRemove }: { places: string[]; onRemove: (place: string) => void }) {
  if (places.length === 0) {
    return <p className="text-body-sm text-on-cover/80">Add one place or several. Their order is your route.</p>
  }
  return (
    <ol aria-label="Your route" className="scrollbar-none mx-bleed flex gap-2 overflow-x-auto px-gutter">
      {places.map((p, i) => (
        <PlaceChip key={p} place={p} order={i + 1} onRemove={() => onRemove(p)} />
      ))}
    </ol>
  )
}

function PlaceChip({ place, order, onRemove }: { place: string; order: number; onRemove: () => void }) {
  const { photo } = useTopPlacePhoto(place)
  const image = placeImage(photo)
  return (
    <li className="flex shrink-0 items-center gap-2 rounded-full bg-scrim/50 py-1 pr-1 pl-1 backdrop-blur-sm">
      <span
        aria-hidden
        className="size-9 shrink-0 overflow-hidden rounded-full bg-muted bg-cover bg-center"
        style={image?.kind === 'place' ? { backgroundColor: image.photo.color, backgroundImage: `url("${photoUrl(image.photo.baseUrl, 96, 1)}")` } : undefined}
      />
      <span className="text-body-sm">
        <span className="sr-only">Stop {order}: </span>
        {shortPlace(place)}
      </span>
      <Button size="icon" variant="ghost" aria-label={`Remove ${place}`} className="size-11 text-on-cover hover:bg-scrim/50" onClick={onRemove}>
        <X aria-hidden className="size-4" />
      </Button>
    </li>
  )
}

// ─── Step 2: the photo stack ──────────────────────────────────────────────────

function PhotoStep({
  places,
  fallbackCover,
  chosen,
  onBack,
  onChoose,
  onChooseOwn,
}: {
  places: string[]
  fallbackCover: string
  chosen: CoverPhoto | null
  onBack: () => void
  onChoose: (photo: CoverPhoto | null) => void
  /** Your own photo for you, plus the place photo the group will see. */
  onChooseOwn: (file: File, groupPhoto: CoverPhoto | null) => void
}) {
  const { photos, status } = usePhotoStack(places)
  const [index, setIndex] = React.useState(0)
  // Come back to the photo picked before, when there was one.
  React.useEffect(() => {
    if (!chosen) return
    const i = photos.findIndex((p) => p.photoId === chosen.photoId)
    if (i > 0) setIndex(i)
  }, [photos.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const current = photos[index] ?? null
  const extra = places.length - 1
  const [pickOwn, picker] = usePhotoPicker((file) => onChooseOwn(file, photos[0] ?? null))

  return (
    <div className="flex min-h-dvh flex-col">
      <PhotoBackdrop cover={fallbackCover} image={placeImage(current)} dim="strong" />
      <StepBar
        left={
          <Button size="icon" variant="ghost" className={ICON_ON_PHOTO} aria-label="Back to places" onClick={onBack}>
            <ArrowLeft aria-hidden />
          </Button>
        }
        label="Your destination"
      />
      <div className="on-cover flex flex-1 flex-col items-center gap-6 px-gutter pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <h1 className="text-center text-display-xl text-balance uppercase">
          {shortPlace(places[0]!)}
          {extra > 0 && <span className="ml-3 align-top text-display-sm normal-case opacity-80">+{extra}</span>}
        </h1>
        <PhotoStack photos={photos} status={status} index={index} onIndexChange={setIndex} fallbackCover={fallbackCover} className="w-full" />
        <div className="flex w-full max-w-[22rem] flex-col gap-3">
          <Button variant="cream" className="text-label tracking-[0.06em]" disabled={!current} onClick={() => onChoose(current)}>
            <CornerDownRight aria-hidden className="size-4" />
            Use this photo
          </Button>
          <Button variant="ghost" className="text-on-cover hover:bg-scrim/40" onClick={() => onChoose(photos[0] ?? null)}>
            {photos.length > 0 ? 'Skip, use the first photo' : 'Continue without a photo'}
          </Button>
          <Button variant="ghost" className="text-on-cover hover:bg-scrim/40" onClick={pickOwn}>
            <ImagePlus aria-hidden />
            Use my own photo
          </Button>
          <p className="text-center text-body-sm text-on-cover/80">Your own photo stays on this device, just for you.</p>
          {picker}
        </div>
      </div>
    </div>
  )
}

// ─── Step 3: details ──────────────────────────────────────────────────────────

type DetailErrors = Partial<Record<'name' | 'startDay' | 'endDay' | 'currency', string>>

function DetailsStep({
  tripId,
  places,
  fallbackCover,
  photo,
  ownPhoto,
  onBack,
}: {
  tripId: string
  places: string[]
  fallbackCover: string
  photo: CoverPhoto | null
  ownPhoto: { file: File; url: string } | null
  onBack: () => void
}) {
  const userId = useUserId()
  const create = useCreateTrip()
  const navigate = useNavigate()
  const formId = React.useId()
  const [name, setName] = React.useState(() => shortPlace(places[0]!))
  const [startDay, setStartDay] = React.useState('')
  const [endDay, setEndDay] = React.useState('')
  const [currency, setCurrency] = React.useState<Currency>(DEFAULT_CURRENCY)
  const [errors, setErrors] = React.useState<DetailErrors>({})
  const [formError, setFormError] = React.useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const parsed = createTripInput.safeParse({
      id: tripId,
      name,
      destinations: places,
      startDay,
      endDay,
      cover: fallbackCover,
      currency,
      ...(photo ? { coverPhoto: { place: photo.place, photoId: photo.photoId } } : {}),
    })
    if (!parsed.success) {
      const next: DetailErrors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof DetailErrors
        if (key in { name: 1, startDay: 1, endDay: 1, currency: 1 }) next[key] ??= issue.message
      }
      setErrors(next)
      if (Object.keys(next).length === 0) setFormError(parsed.error.issues[0]?.message ?? 'Check the details')
      return
    }
    setErrors({})
    try {
      // Offline the trip waits for a signal (spec 0011): it is already on home under its own id.
      const view = (await create.mutateAsync(parsed.data)) as CreatedTripView | undefined
      const id = view?.id ?? parsed.data.id
      if (view?.coverPhotoDropped && !ownPhoto) toast("Couldn't keep that photo. The colour cover is used for now.")
      if (ownPhoto && userId) {
        try {
          await saveDeviceCover(userId, id, ownPhoto.file)
        } catch (err) {
          toast(err instanceof DeviceStorageError ? err.message : DEVICE_SAVE_FAILED)
        }
      }
      await navigate({ to: '/trips/$tripId', params: { tripId: id }, replace: true, viewTransition: true })
    } catch (err) {
      setFormError(errorText(err))
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PhotoBackdrop
        cover={fallbackCover}
        image={ownPhoto ? { kind: 'device', url: ownPhoto.url } : placeImage(photo)}
        style={{ viewTransitionName: coverTransitionName(tripId) }}
      />
      <StepBar
        left={
          <Button size="icon" variant="ghost" className={ICON_ON_PHOTO} aria-label="Back to photos" onClick={onBack}>
            <ArrowLeft aria-hidden />
          </Button>
        }
        label={places.map(shortPlace).join(' · ')}
      />
      <div className="flex flex-1 flex-col justify-end px-gutter pt-10 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:items-center md:justify-center">
        <GlassPanel className="w-full md:max-w-lg">
          <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
            <h1 className="text-display-sm">The details</h1>
            <Field label="Trip name" error={errors.name}>
              <Input value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start day" error={errors.startDay}>
                <DateField
                  name="startDay"
                  value={startDay}
                  onValueChange={(v) => {
                    setStartDay(v)
                    if (v && (!endDay || endDay < v)) setEndDay(v)
                  }}
                />
              </Field>
              <Field label="End day" error={errors.endDay}>
                <DateField name="endDay" min={startDay || undefined} value={endDay} onValueChange={setEndDay} />
              </Field>
            </div>
            <Field label="Currency" hint="For rough costs in the plan.">
              <Select value={currency} onValueChange={(v) => setCurrency(v as Currency)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {formError && <FormMessage>{formError}</FormMessage>}
            <Button
              type="submit"
              variant="cream"
              size="lg"
              className={cn('mt-1 text-label tracking-[0.06em]')}
             
              loading={create.isPending}
            >
              <CornerDownRight aria-hidden className="size-4" />
              Create trip
            </Button>
          </form>
        </GlassPanel>
      </div>
    </div>
  )
}
