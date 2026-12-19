import { ChevronDown, ChevronRight, Lock, Plus, Trash2, Users } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { initials } from '@/components/avatar-stack'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { SectionHeader } from '@/components/section-header'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { countLabel, OTHER_SECTION, parsePaste, type SectionGroup } from '@/lib/packing-rules'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'
import type { PackingItemView, PackingList } from '../../shared/schema/packing-api'
import type { MemberView } from '../../shared/schema/trip-api'

/**
 * The pieces of the Packing page (spec 0013). They fetch nothing: the route
 * passes plain data and handlers in.
 */

/** The name of a current member, or null (a person who left is named by the item itself). */
export type NameOf = (userId: string | null) => string | null

/** A small circle with the assignee's initials (AC-2). */
export function AssigneeDot({ name }: { name: string }) {
  return (
    <Avatar aria-hidden className="size-8 text-body-sm">
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

type RowProps = {
  item: PackingItemView
  /** Show the assignee circle and "Packed by" (the Shared tab, AC-2, AC-3). */
  shared: boolean
  nameOf: NameOf
  /** Show the section as a small label (inside the Packed section, AC-3). */
  showSection?: boolean
  onToggle: (item: PackingItemView) => void
  onOpen: (item: PackingItemView) => void
}

/** One item: a checkbox to pack it, and its text to open the item sheet (AC-2). */
export function PackingRow({ item, shared, nameOf, showSection, onToggle, onOpen }: RowProps) {
  const assignee = shared ? nameOf(item.assigneeId) : null
  const packedBy = shared && item.packed ? (nameOf(item.packedBy) ?? item.packedByName ?? 'Someone who left') : null
  const meta = [showSection && item.section ? item.section : null, packedBy ? `Packed by ${packedBy}` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-1.5 sm:px-5">
      <Checkbox checked={item.packed} onCheckedChange={() => onToggle(item)} aria-label={`Packed: ${item.text}`} />
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="press -my-1 flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-sm py-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className={cn('text-body break-words', item.packed && 'text-muted-foreground line-through')}>
          {item.text}
        </span>
        {meta && <span className="text-body-sm text-muted-foreground">{meta}</span>}
      </button>
      {assignee && (
        <span className="flex shrink-0 items-center gap-2" title={`Assigned to ${assignee}`}>
          <AssigneeDot name={assignee} />
          <span className="sr-only">Assigned to {assignee}</span>
        </span>
      )}
    </li>
  )
}

/** Unpacked items under their section headings; no heading when nothing has a section (AC-2). */
export function SectionedRows({ sections, ...row }: { sections: SectionGroup[] } & Omit<RowProps, 'item'>) {
  const headed = sections.some((s) => s.name !== null)
  return (
    <>
      {sections.map((s) => {
        const id = `packing-sec-${s.name ?? 'other'}`.replace(/\s+/g, '-')
        return (
          <section key={s.name ?? '__none'} aria-labelledby={headed ? id : undefined} className="flex flex-col gap-1">
            {headed && <SectionHeader id={id} title={s.name ?? OTHER_SECTION} />}
            <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
              {s.items.map((item) => (
                <PackingRow key={item.id} item={item} {...row} />
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}

/** "Packed (N)", collapsed each time the page opens (AC-3). */
export function PackedSection({
  items,
  ...row
}: { items: PackingItemView[] } & Omit<RowProps, 'item' | 'showSection'>) {
  const [open, setOpen] = React.useState(false)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="packing-packed" className="flex flex-col gap-1">
      <h2 id="packing-packed">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="packing-packed-list"
          onClick={() => setOpen((o) => !o)}
          className="press flex min-h-11 items-center gap-1 rounded-sm px-1 text-label text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
          {`Packed (${items.length})`}
        </button>
      </h2>
      <div id="packing-packed-list" hidden={!open}>
        {open && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
            {items.map((item) => (
              <PackingRow key={item.id} item={item} showSection {...row} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

/** Who can see this list, said out loud (AC-4). */
export function ListNote({ list }: { list: PackingList }) {
  const Icon = list === 'mine' ? Lock : Users
  return (
    <p className="flex items-center gap-2 px-1 text-body-sm text-muted-foreground">
      <Icon className="size-4 shrink-0" aria-hidden />
      {list === 'mine' ? 'Only you can see this list' : 'Everyone on the trip can see and edit this list'}
    </p>
  )
}

/** Sections already used, offered as suggestions in the section boxes. */
export function SectionSuggestions({ id, sections }: { id: string; sections: readonly string[] }) {
  return (
    <datalist id={id}>
      {sections.map((s) => (
        <option key={s} value={s} />
      ))}
    </datalist>
  )
}

type AddBoxProps = {
  list: PackingList
  sections: readonly string[]
  /** The section chosen last on this tab (kept while the page stays open). */
  section: string
  onSectionChange: (section: string) => void
  onAdd: (text: string, section: string) => Promise<void>
  onPaste: () => void
}

/**
 * The quick add box (AC-6): type and press Enter; it stays open and focused
 * for the next one. The section box suggests the sections already used and
 * takes a new name; empty means no section.
 */
export function AddBox({ list, sections, section, onSectionChange, onAdd, onPaste }: AddBoxProps) {
  const [text, setText] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const listId = React.useId()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    setText('')
    setError(null)
    onAdd(value, section).catch((err: unknown) => {
      setText(value)
      setError(errorText(err))
    })
    inputRef.current?.focus()
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2"
      aria-label={list === 'shared' ? 'Add to the shared list' : 'Add to your list'}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          ref={inputRef}
          aria-label="Item to pack"
          placeholder="Add an item"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={CAPS.listText + 20}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (error) setError(null)
          }}
          className="sm:flex-1"
        />
        <div className="flex gap-2">
          <Input
            aria-label="Section"
            placeholder="Section (optional)"
            autoComplete="off"
            list={listId}
            maxLength={CAPS.section}
            value={section}
            onChange={(e) => onSectionChange(e.target.value)}
            className="min-w-0 flex-1 sm:w-48 sm:flex-none"
          />
          <Button type="submit" size="icon" aria-label="Add item" disabled={text.trim().length === 0}>
            <Plus aria-hidden />
          </Button>
        </div>
      </div>
      <SectionSuggestions id={listId} sections={sections} />
      <div className="flex items-start justify-between gap-3 px-1">
        <p className="text-body-sm text-destructive" role="alert">
          {error}
        </p>
        <button
          type="button"
          onClick={onPaste}
          className="press -my-2 shrink-0 rounded-sm py-2 text-body-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Paste a list
        </button>
      </div>
    </form>
  )
}

type ItemSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: PackingItemView
  sections: readonly string[]
  /** Current members, for "Assigned to" on the shared list. */
  members: readonly Pick<MemberView, 'userId' | 'name'>[]
  onSave: (patch: { text?: string; section?: string | null; assigneeId?: string | null }) => Promise<void>
  onDelete: () => void
}

/** Edit one item: text, section, assignee (shared list only), delete (AC-9, AC-10). */
export function PackingItemSheet({ open, onOpenChange, item, sections, members, onSave, onDelete }: ItemSheetProps) {
  const formId = React.useId()
  const listId = React.useId()
  const [text, setText] = React.useState(item.text)
  const [section, setSection] = React.useState(item.section ?? '')
  const [assignee, setAssignee] = React.useState(item.assigneeId ?? 'none')
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setText(item.text)
      setSection(item.section ?? '')
      setAssignee(item.assigneeId ?? 'none')
      setError(null)
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return setError('Type what to pack')
    const patch: Parameters<ItemSheetProps['onSave']>[0] = {}
    if (text.trim() !== item.text) patch.text = text
    if ((section.trim() || null) !== item.section) patch.section = section.trim() || null
    const nextAssignee = assignee === 'none' ? null : assignee
    if (item.list === 'shared' && nextAssignee !== item.assigneeId) patch.assigneeId = nextAssignee
    if (Object.keys(patch).length === 0) return onOpenChange(false)
    setSaving(true)
    setError(null)
    try {
      await onSave(patch)
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  // An assignee who has since left still shows, so the choice is not silently changed.
  const known = members.some((m) => m.userId === assignee)

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Edit item"
      description={item.list === 'shared' ? 'Everyone on the trip sees this item.' : 'Only you see this item.'}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-destructive" onClick={onDelete} disabled={saving}>
            <Trash2 aria-hidden />
            Delete item
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field label="Text">
          <Input
            name="text"
            autoComplete="off"
            maxLength={CAPS.listText + 20}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <Field label="Section" hint="Optional. Items with no section sit under Other.">
          <Input
            name="section"
            autoComplete="off"
            list={listId}
            maxLength={CAPS.section}
            value={section}
            onChange={(e) => setSection(e.target.value)}
          />
        </Field>
        <SectionSuggestions id={listId} sections={sections} />
        {item.list === 'shared' && (
          <Field label="Assigned to">
            <Select value={assignee} onValueChange={setAssignee}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nobody</SelectItem>
                {!known && assignee !== 'none' && <SelectItem value={assignee}>Someone who left</SelectItem>}
                {members.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}

type PasteSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  list: PackingList
  sections: readonly string[]
  section: string
  onSectionChange: (section: string) => void
  /** How many more items the list can take (AC-13). */
  room: number
  onAdd: (lines: string[], section: string) => Promise<void>
}

/** "Paste a list": one item per line, added together (AC-8). */
export function PasteSheet({
  open,
  onOpenChange,
  list,
  sections,
  section,
  onSectionChange,
  room,
  onAdd,
}: PasteSheetProps) {
  const formId = React.useId()
  const listId = React.useId()
  const [raw, setRaw] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setRaw('')
      setError(null)
      setSaving(false)
    }
  }

  const parsed = React.useMemo(() => parsePaste(raw, room), [raw, room])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (parsed.lines.length === 0 || parsed.problem) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(parsed.lines, section)
      onOpenChange(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Paste a list"
      description={
        list === 'shared'
          ? 'One item per line. They go on the shared list.'
          : 'One item per line. They go on your own list.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={saving}
            disabled={parsed.lines.length === 0 || parsed.problem !== null}
          >
            {parsed.lines.length > 0 ? `Add ${countLabel(parsed.lines.length)}` : 'Add'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field
          label="Your list"
          hint={
            parsed.lines.length > 0 ? countLabel(parsed.lines.length) : 'Bullets and checkboxes are removed for you.'
          }
          error={parsed.problem}
        >
          <Textarea
            name="list"
            rows={8}
            placeholder={'e.g.\nPassport\nCharger\nSunscreen'}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        </Field>
        <Field label="Section" hint="Optional. All the pasted items go in this section.">
          <Input
            name="section"
            autoComplete="off"
            list={listId}
            maxLength={CAPS.section}
            value={section}
            onChange={(e) => onSectionChange(e.target.value)}
          />
        </Field>
        <SectionSuggestions id={listId} sections={sections} />
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
