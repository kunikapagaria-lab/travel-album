import { MapPin, X } from 'lucide-react'
import { PlaceSearch } from '@/components/place-search'
import { withDraft } from '@/lib/trip-form'

type PlacesInputProps = {
  /** The places so far. */
  value: readonly string[]
  onValueChange: (places: string[]) => void
  /** Text typed but not yet added. The parent keeps it, so saving can add it too. */
  onDraftChange: (draft: string) => void
  max: number
  maxLength: number
}

/**
 * Places as removable chips, with the same suggestions as the New trip screen
 * (cities, states and countries from files that ship with the app). Enter adds
 * the top suggestion, or the text as typed.
 */
export function PlacesInput({ value, onValueChange, onDraftChange, max, maxLength }: PlacesInputProps) {
  const full = value.length >= max

  const remove = (i: number) => {
    onValueChange(value.filter((_, j) => j !== i))
  }

  return (
    <div className="flex flex-col gap-3">
      <PlaceSearch
        tone="sheet"
        disabled={full}
        placeholder={full ? `That's ${max} places, the most a trip holds` : 'Search a city, state or country'}
        onTextChange={onDraftChange}
        onPick={(place) => {
          const next = withDraft(value, place.slice(0, maxLength), max)
          if (next.length !== value.length) onValueChange(next)
          onDraftChange('')
        }}
      />
      {value.length > 0 && (
        <ul aria-label="Places added" className="flex flex-wrap gap-2">
          {value.map((place, i) => (
            <li key={`${place}-${i}`}>
              <span className="inline-flex h-11 items-center gap-1.5 rounded-full bg-muted pl-3.5 text-body text-foreground">
                <MapPin className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />
                <span className="max-w-[16ch] truncate">{place}</span>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Remove ${place}`}
                  className="press grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-background/60 hover:text-foreground"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
