import { Plus } from 'lucide-react'
import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from '@/components/ui/sonner'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'

export type CheckRow = { id: string; text: string; checked: boolean }
export type ListKind = 'shared' | 'mine'

const TABS: readonly { id: ListKind; label: string }[] = [
  { id: 'shared', label: 'Shared' },
  { id: 'mine', label: 'Mine' },
]

/**
 * A bare list for Prep: a heading with a small +, Shared and Mine, then only what
 * has been added, each with its checkbox. Ticked items drop to the bottom, struck through. The
 * + opens a single line to type in; Enter adds and keeps it open for the next
 * one. Tapping an item's words opens it to edit or delete.
 */
export function CheckList({
  id,
  title,
  list,
  onListChange,
  rows,
  addLabel,
  onAdd,
  onToggle,
  onOpen,
}: {
  /** The section's hash target. */
  id: string
  title: string
  /** Which list shows: the whole group's, or only yours. */
  list: ListKind
  onListChange: (list: ListKind) => void
  rows: readonly CheckRow[]
  addLabel: string
  onAdd: (text: string) => Promise<void>
  onToggle: (id: string) => void
  onOpen: (id: string) => void
}) {
  const [adding, setAdding] = React.useState(false)
  const [text, setText] = React.useState('')
  const sorted = [...rows].sort((a, b) => Number(a.checked) - Number(b.checked))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return setAdding(false)
    setText('')
    try {
      await onAdd(value)
    } catch (err) {
      setText(value)
      toast(errorText(err))
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="scroll-mt-6 text-heading">
          {title}
        </h2>
        <Button
          size="icon"
          variant="ghost"
          aria-label={addLabel}
          aria-expanded={adding}
          onClick={() => setAdding((a) => !a)}
        >
          <Plus aria-hidden />
        </Button>
      </div>

      {/* Plain words with an underline on the one showing; no boxes. */}
      <div role="tablist" aria-label={`${title} lists`} className="flex gap-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={list === t.id}
            onClick={() => onListChange(t.id)}
            className={cn(
              'min-h-11 border-b-2 text-body font-medium focus-visible:outline-2 focus-visible:outline-ring',
              list === t.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {adding && (
        <form onSubmit={submit}>
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
            onBlur={() => !text.trim() && setAdding(false)}
            placeholder={addLabel}
            aria-label={addLabel}
            enterKeyHint="done"
            className="h-11 w-full border-b border-input bg-transparent text-body outline-none placeholder:text-muted-foreground focus:border-foreground"
          />
        </form>
      )}

      {sorted.length > 0 && (
        <ul className="flex flex-col">
          {sorted.map((r) => (
            <li key={r.id} className="flex min-h-11 items-center gap-3">
              <Checkbox checked={r.checked} onCheckedChange={() => onToggle(r.id)} aria-label={r.text} />
              <button
                type="button"
                onClick={() => onOpen(r.id)}
                className={cn(
                  'min-h-11 min-w-0 flex-1 rounded-sm text-left text-body break-words focus-visible:outline-2 focus-visible:outline-ring',
                  r.checked && 'text-muted-foreground line-through',
                )}
              >
                {r.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
