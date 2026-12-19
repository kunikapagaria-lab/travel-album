import { useQuery } from '@tanstack/react-query'
import { MapPin, Search } from 'lucide-react'
import * as React from 'react'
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
 * cities, from files that come with the app (no outside service). Cities start
 * after two letters. Anything not listed can be added as typed.
 */
export function PlaceSearch({ onPick, disabled }: { onPick: (place: string) => void; disabled?: boolean }) {
  const [text, setText] = React.useState('')
  const typed = text.trim()
  const shard = cityShard(typed)
  const index = useQuery(searchIndexQuery)
  const countries = useQuery(countriesQuery)
  const cities = useQuery({ ...citiesQuery(shard ?? ''), enabled: !!shard })
  const names = React.useMemo(() => new Map(countries.data?.map((c) => [c.code, c.name])), [countries.data])
  const results = React.useMemo(
    () => suggestPlaces(index.data ?? [], shard ? (cities.data ?? []) : [], (code) => names.get(code) ?? code, typed),
    [index.data, cities.data, shard, names, typed],
  )
  const listId = React.useId()

  const pick = (place: string) => {
    onPick(place)
    setText('')
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          aria-hidden
          strokeWidth={1.5}
          className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-on-cover/60"
        />
        <input
          type="search"
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (typed) pick(results[0]?.value ?? typed)
            } else if (e.key === 'Escape') setText('')
          }}
          placeholder="Search a city, state or country"
          aria-label="Search a city, state or country"
          aria-controls={listId}
          autoComplete="off"
          enterKeyHint="search"
          className="nt-search text-sm placeholder:text-on-cover/50"
        />
      </div>
      <div id={listId} aria-live="polite" className="empty:hidden">
        {typed && (
          <ul className="nt-results max-h-72 overflow-y-auto py-1">
            {results.map((r) => (
              <li key={r.value}>
                <button
                  type="button"
                  onClick={() => pick(r.value)}
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-1 text-left hover:bg-on-cover/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <MapPin aria-hidden className="size-4 shrink-0 text-on-cover/60" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm break-words">{r.name}</span>
                    {r.where && <span className="block text-xs text-on-cover/60">{r.where}</span>}
                  </span>
                  <span className="text-[0.625rem] uppercase text-on-cover/45">{r.kind}</span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => pick(typed)}
                className="min-h-10 w-full px-3 text-left text-xs text-on-cover/80 hover:bg-on-cover/10"
              >
                Add “{typed}” as typed
              </button>
            </li>
            <li className="px-3 py-1 text-[0.625rem] text-on-cover/45">{PLACE_DATA_CREDIT}</li>
          </ul>
        )}
        {typed && (index.isError || cities.isError) && (
          <p className="pt-1 text-body-sm">Couldn't load places. Check your connection.</p>
        )}
      </div>
    </div>
  )
}
