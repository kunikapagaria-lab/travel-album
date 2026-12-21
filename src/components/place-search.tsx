import { useQuery } from '@tanstack/react-query'
import { MapPin, Search } from 'lucide-react'
import * as React from 'react'
import { useOnline } from '@/lib/hooks'
import { placeLookupQuery } from '@/lib/place-lookup'
import { cn } from '@/lib/utils'
import {
  citiesQuery,
  cityShard,
  countriesQuery,
  PLACE_DATA_CREDIT,
  searchIndexQuery,
  suggestPlaces,
} from '@/lib/places'

/**
 * The search bar that suggests places as you type: countries, states and
 * cities, and live places (forts, beaches, cafés) from a free search over OpenStreetMap. Cities start
 * after two letters, live places after three. Anything not listed can be added as typed.
 */
export function PlaceSearch({
  onPick,
  onTextChange,
  disabled,
  tone = 'cover',
  placeholder = 'Search a city, state or country',
}: {
  onPick: (place: string) => void
  /** Each change of the typed text, so a form can add what was typed but not picked when it saves. */
  onTextChange?: (text: string) => void
  disabled?: boolean
  /** "cover" is light on a photo (New trip); "sheet" follows the page colours (a sheet or form). */
  tone?: 'cover' | 'sheet'
  placeholder?: string
}) {
  const sheet = tone === 'sheet'
  const [text, setText] = React.useState('')
  const typed = text.trim()
  const shard = cityShard(typed)
  const index = useQuery(searchIndexQuery)
  const countries = useQuery(countriesQuery)
  const cities = useQuery({ ...citiesQuery(shard ?? ''), enabled: !!shard })
  const names = React.useMemo(() => new Map(countries.data?.map((c) => [c.code, c.name])), [countries.data])
  const bundled = React.useMemo(
    () => suggestPlaces(index.data ?? [], shard ? (cities.data ?? []) : [], (code) => names.get(code) ?? code, typed),
    [index.data, cities.data, shard, names, typed],
  )
  // Live search for any place (a fort, a beach, a café), after a short pause in typing. The bundled lists fill in
  // while it loads, and answer alone when offline or if the lookup fails.
  const online = useOnline()
  const [settled, setSettled] = React.useState('')
  React.useEffect(() => {
    const t = setTimeout(() => setSettled(typed), 300)
    return () => clearTimeout(t)
  }, [typed])
  const lookup = useQuery({ ...placeLookupQuery(settled), enabled: online && settled.length >= 3 && settled === typed })
  const results = React.useMemo(() => {
    const seen = new Set<string>()
    const merged: { value: string; name: string; where: string | null; kind: string }[] = []
    for (const r of [...(lookup.data ?? []), ...bundled]) {
      const key = r.value.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(r)
    }
    return merged.slice(0, 12)
  }, [lookup.data, bundled])
  const listId = React.useId()

  const pick = (place: string) => {
    onPick(place)
    setText('')
    onTextChange?.('')
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          aria-hidden
          strokeWidth={1.5}
          className={cn(
            'pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2',
            sheet ? 'text-muted-foreground' : 'text-on-cover/60',
          )}
        />
        <input
          type="search"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value)
            onTextChange?.(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (typed) pick(results[0]?.value ?? typed)
            } else if (e.key === 'Escape') {
              setText('')
              onTextChange?.('')
            }
          }}
          placeholder={placeholder}
          aria-label="Search a city, state or country"
          aria-controls={listId}
          autoComplete="off"
          enterKeyHint="search"
          className={
            sheet
              ? 'h-12 w-full rounded-full border border-input bg-background pr-4 pl-11 text-sm outline-none placeholder:text-muted-foreground focus:border-ring disabled:opacity-50'
              : 'nt-search text-sm placeholder:text-on-cover/50'
          }
        />
      </div>
      <div id={listId} aria-live="polite" className="empty:hidden">
        {typed && (
          <ul
            className={cn(
              'max-h-72 overflow-y-auto py-1',
              sheet ? 'rounded-2xl border border-border bg-background' : 'nt-results',
            )}
          >
            {results.map((r) => (
              <li key={r.value}>
                <button
                  type="button"
                  onClick={() => pick(r.value)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 px-3 py-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                    sheet ? 'hover:bg-muted' : 'hover:bg-on-cover/10',
                  )}
                >
                  <MapPin
                    aria-hidden
                    className={cn('size-4 shrink-0', sheet ? 'text-muted-foreground' : 'text-on-cover/60')}
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm break-words">{r.name}</span>
                    {r.where && (
                      <span className={cn('block text-xs', sheet ? 'text-muted-foreground' : 'text-on-cover/60')}>
                        {r.where}
                      </span>
                    )}
                  </span>
                  <span
                    className={cn('text-[0.625rem] uppercase', sheet ? 'text-muted-foreground' : 'text-on-cover/45')}
                  >
                    {r.kind}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => pick(typed)}
                className={cn(
                  'min-h-10 w-full px-3 text-left text-xs',
                  sheet ? 'text-foreground hover:bg-muted' : 'text-on-cover/80 hover:bg-on-cover/10',
                )}
              >
                Add “{typed}” as typed
              </button>
            </li>
            <li className={cn('px-3 py-1 text-[0.625rem]', sheet ? 'text-muted-foreground' : 'text-on-cover/45')}>
              {PLACE_DATA_CREDIT}
            </li>
          </ul>
        )}
        {typed && (index.isError || cities.isError) && (
          <p className="pt-1 text-body-sm">Couldn't load places. Check your connection.</p>
        )}
      </div>
    </div>
  )
}
