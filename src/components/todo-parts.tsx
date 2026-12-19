import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import * as React from 'react'
import { FormMessage } from '@/components/auth-layout'
import { AssigneeDot, type NameOf } from '@/components/packing-parts'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { parseTodoPaste, taskCount } from '@/lib/todo-rules'
import { errorText } from '@/lib/trips'
import { cn } from '@/lib/utils'
import { CAPS } from '../../shared/primitives'
import type { MemberView } from '../../shared/schema/trip-api'
import type { TodoList, TodoView } from '../../shared/schema/todos-api'

/**
 * The pieces of the To do page (spec 0014). They fetch nothing: the route
 * passes plain data and handlers in. The list note ("Only you can see this
 * list") is shared with Packing.
 */

type RowProps = {
  item: TodoView
  /** Show the assignee circle and "Done by" (the Shared tab, AC-2, AC-3). */
  shared: boolean
  nameOf: NameOf
  onToggle: (item: TodoView) => void
  onOpen: (item: TodoView) => void
}

/** One task: a checkbox to tick it, and its text to open the task sheet (AC-2). */
export function TodoRow({ item, shared, nameOf, onToggle, onOpen }: RowProps) {
  const assignee = shared ? nameOf(item.assigneeId) : null
  const doneBy = shared && item.done ? (nameOf(item.doneBy) ?? item.doneByName ?? 'Someone who left') : null
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-1.5 sm:px-5">
      <Checkbox checked={item.done} onCheckedChange={() => onToggle(item)} aria-label={`Done: ${item.text}`} />
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="press -my-1 flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-sm py-1 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className={cn('text-body break-words', item.done && 'text-muted-foreground line-through')}>
          {item.text}
        </span>
        {doneBy && <span className="text-body-sm text-muted-foreground">{`Done by ${doneBy}`}</span>}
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

/** The open tasks, one flat list (AC-2). */
export function OpenTodos({ items, ...row }: { items: TodoView[] } & Omit<RowProps, 'item'>) {
  if (items.length === 0) return null
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
      {items.map((item) => (
        <TodoRow key={item.id} item={item} {...row} />
      ))}
    </ul>
  )
}

/** "Done (N)", collapsed each time the page opens (AC-3). */
export function DoneSection({ items, ...row }: { items: TodoView[] } & Omit<RowProps, 'item'>) {
  const [open, setOpen] = React.useState(false)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="todo-done" className="flex flex-col gap-1">
      <h2 id="todo-done">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="todo-done-list"
          onClick={() => setOpen((o) => !o)}
          className="press flex min-h-11 items-center gap-1 rounded-sm px-1 text-label text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
          {`Done (${items.length})`}
        </button>
      </h2>
      <div id="todo-done-list" hidden={!open}>
        {open && (
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-card">
            {items.map((item) => (
              <TodoRow key={item.id} item={item} {...row} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

type AddBoxProps = {
  list: TodoList
  onAdd: (text: string) => Promise<void>
  onPaste: () => void
}

/** The quick add box (AC-6): type and press Enter; it stays open and focused for the next one. */
export function TodoAddBox({ list, onAdd, onPaste }: AddBoxProps) {
  const [text, setText] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    setText('')
    setError(null)
    onAdd(value).catch((err: unknown) => {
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
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          aria-label="Task to do"
          placeholder="Add a task"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={CAPS.listText + 20}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (error) setError(null)
          }}
          className="flex-1"
        />
        <Button type="submit" size="icon" aria-label="Add task" disabled={text.trim().length === 0}>
          <Plus aria-hidden />
        </Button>
      </div>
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

type TaskSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: TodoView
  /** Current members, for "Assigned to" on the shared list. */
  members: readonly Pick<MemberView, 'userId' | 'name'>[]
  onSave: (patch: { text?: string; assigneeId?: string | null }) => Promise<void>
  onDelete: () => void
}

/** Edit one task: text and assignee (shared list only), delete (AC-9, AC-10). */
export function TodoSheet({ open, onOpenChange, item, members, onSave, onDelete }: TaskSheetProps) {
  const formId = React.useId()
  const [text, setText] = React.useState(item.text)
  const [assignee, setAssignee] = React.useState(item.assigneeId ?? 'none')
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [wasOpen, setWasOpen] = React.useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setText(item.text)
      setAssignee(item.assigneeId ?? 'none')
      setError(null)
      setSaving(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return setError('Type what to do')
    const patch: Parameters<TaskSheetProps['onSave']>[0] = {}
    if (text.trim() !== item.text) patch.text = text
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
      title="Edit task"
      description={item.list === 'shared' ? 'Everyone on the trip sees this task.' : 'Only you see this task.'}
      footer={
        <>
          <Button variant="ghost" className="mr-auto text-destructive" onClick={onDelete} disabled={saving}>
            <Trash2 aria-hidden />
            Delete task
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
  list: TodoList
  /** How many more tasks the list can take (AC-13). */
  room: number
  onAdd: (lines: string[]) => Promise<void>
}

/** "Paste a list": one task per line, added together (AC-8). */
export function TodoPasteSheet({ open, onOpenChange, list, room, onAdd }: PasteSheetProps) {
  const formId = React.useId()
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

  const parsed = React.useMemo(() => parseTodoPaste(raw, room), [raw, room])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (parsed.lines.length === 0 || parsed.problem) return
    setSaving(true)
    setError(null)
    try {
      await onAdd(parsed.lines)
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
          ? 'One task per line. They go on the shared list.'
          : 'One task per line. They go on your own list.'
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
            {parsed.lines.length > 0 ? `Add ${taskCount(parsed.lines.length)}` : 'Add'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <Field
          label="Your list"
          hint={
            parsed.lines.length > 0 ? taskCount(parsed.lines.length) : 'Bullets and checkboxes are removed for you.'
          }
          error={parsed.problem}
        >
          <Textarea
            name="list"
            rows={8}
            placeholder={'e.g.\nBuy travel insurance\nWeb check in\nExchange money'}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        </Field>
        {error && <FormMessage>{error}</FormMessage>}
      </form>
    </ResponsiveSheet>
  )
}
