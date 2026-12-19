import { MapPin, Plus, X } from 'lucide-react'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { withDraft } from '@/lib/trip-form'

type PlacesInputProps = Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> & {
  /** The places so far. */
  value: readonly string[]
  onValueChange: (places: string[]) => void
  /** Text typed but not yet added. Kept by the parent, so saving can add it too. */
  draft: string
  onDraftChange: (draft: string) => void
  max: number
  maxLength: number
}

/**
 * Places as removable chips. Type a place and press Enter, a comma or Add.
 * Backspace in the empty box removes the last chip. Wrap it in a `Field`; the
 * label points at the text box.
 */
export function PlacesInput({
  value,
  onValueChange,
  draft,
  onDraftChange,
  max,
  maxLength,
  ...inputProps
}: PlacesInputProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const full = value.length >= max

  const add = () => {
    const next = withDraft(value, draft, max)
    if (next.length !== value.length) onValueChange(next)
    onDraftChange('')
  }

  const remove = (i: number) => {
    onValueChange(value.filter((_, j) => j !== i))
    inputRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          {...inputProps}
          value={draft}
          maxLength={maxLength}
          disabled={full}
          placeholder={full ? `That's ${max} places, the most a trip holds` : 'Add a place, e.g. Kochi'}
          enterKeyHint="enter"
          onChange={(e) => {
            const text = e.target.value
            if (text.endsWith(',')) {
              const next = withDraft(value, text.slice(0, -1), max)
              if (next.length !== value.length) onValueChange(next)
              onDraftChange('')
              return
            }
            onDraftChange(text)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
              onValueChange(value.slice(0, -1))
            }
          }}
        />
        <Button type="button" variant="secondary" onClick={add} disabled={full || !draft.trim()} className="shrink-0">
          <Plus aria-hidden />
          Add
        </Button>
      </div>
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
