import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import * as React from 'react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Input } from '@/components/ui/input'
import { PLACE_DATA_CREDIT, placeLabel, searchIndexQuery, searchPlaces, type Country } from '@/lib/places'

/**
 * Place search, always one tap away on the wheel (spec 0008, AC-17): countries
 * and states by name, accents and case ignored, listed as "Kerala · India".
 * Only places in the data can be added here; others go in later as text in
 * Trip details.
 */
export function PlaceSearchSheet({
  open,
  onOpenChange,
  initialText,
  countries,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What to start with, e.g. the letter typed on the wheel. */
  initialText: string
  countries: readonly Country[]
  onPick: (place: string) => void
}) {
  const index = useQuery({ ...searchIndexQuery, enabled: open })
  const [text, setText] = React.useState(initialText)
  const [opened, setOpened] = React.useState(open)
  // Start fresh each time it opens, from the letter that opened it.
  if (open !== opened) {
    setOpened(open)
    if (open) setText(initialText)
  }
  const names = React.useMemo(() => new Map(countries.map((c) => [c.code, c.name])), [countries])
  const results = React.useMemo(() => (index.data ? searchPlaces(index.data, text) : []), [index.data, text])
  const listId = React.useId()

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Search places" description="Countries and states. Cities come later.">
      <div className="flex flex-col gap-4">
        <Input
          autoFocus
          type="search"
          inputMode="search"
          placeholder="Kerala, France, Bali…"
          aria-label="Place name"
          aria-controls={listId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault()
              const [name, code, kind] = results[0]
              onPick(kind === 's' ? placeLabel(name, names.get(code)) : name)
            }
          }}
        />
        <div id={listId} aria-live="polite">
          {index.isPending ? (
            <p className="text-body-sm text-muted-foreground">Loading places</p>
          ) : index.isError ? (
            <p className="text-body-sm text-muted-foreground">Couldn't load places. Check your connection.</p>
          ) : !text.trim() ? (
            <p className="text-body-sm text-muted-foreground">Type a country or a state.</p>
          ) : results.length === 0 ? (
            <p className="text-body text-foreground">No place called “{text.trim()}”</p>
          ) : (
            <ul className="flex max-h-[50dvh] flex-col overflow-y-auto">
              {results.map(([name, code, kind]) => {
                const country = names.get(code) ?? code
                return (
                  <li key={`${kind}-${code}-${name}`}>
                    <button
                      type="button"
                      onClick={() => onPick(kind === 's' ? placeLabel(name, country) : name)}
                      className="flex min-h-12 w-full items-center gap-3 rounded-sm px-2 text-left hover:bg-muted"
                    >
                      <MapPin className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
                      <span className="text-body">
                        {name}
                        {kind === 's' && <span className="text-muted-foreground"> · {country}</span>}
                      </span>
                      {kind === 'c' && <span className="ml-auto text-label text-muted-foreground">Country</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <p className="text-label font-normal normal-case tracking-normal text-muted-foreground">{PLACE_DATA_CREDIT}</p>
      </div>
    </ResponsiveSheet>
  )
}
