import { useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { v7 as uuidv7 } from 'uuid'
import { AttachedPhotos } from '@/components/album-parts'
import { InlineItemEditor } from '@/components/inline-item-editor'
import type { DayOption } from '@/components/item-fields'
import { ItemSheet } from '@/components/item-sheet'
import { toast } from '@/components/ui/sonner'
import { reloadContacts } from '@/lib/contacts'
import { useCreateItem, useDeleteItem, useUpdateItem } from '@/lib/items'
import {
  changedItemFields,
  emptyForm,
  fieldsFromForm,
  formFromItem,
  restoreInput,
  type ItemFormValues,
} from '@/lib/plan'
import { errorText } from '@/lib/trips'
import type { ItemView } from '../../../../shared/schema/item-api'
import type { TripView } from '../../../../shared/schema/trip-api'
import { dayRange, formatDayLabel } from '../../../../shared/time'

type ItemSheetState =
  | { mode: 'create'; id: string; initial: ItemFormValues }
  | { mode: 'edit'; item: ItemView; initial: ItemFormValues }

const UNDO_MS = 6000

/**
 * The item sheet and its flows, shared by Plan (spec 0006) and Today
 * (spec 0010): add on a day, edit, save as new after an edit clash, delete
 * with Undo, add a category. Render `element` once in the tab.
 */
export function useItemFlows(trip: TripView) {
  const queryClient = useQueryClient()
  const create = useCreateItem(trip.id)
  const update = useUpdateItem(trip.id)
  const del = useDeleteItem(trip.id)

  const [sheet, setSheet] = React.useState<ItemSheetState | null>(null)
  const [open, setOpen] = React.useState(false)

  const days = React.useMemo<DayOption[]>(
    () =>
      dayRange(trip.startDay, trip.endDay).map((day, i) => ({ day, label: `Day ${i + 1} · ${formatDayLabel(day)}` })),
    [trip.startDay, trip.endDay],
  )

  const openCreate = (day: string | null) => {
    setSheet({ mode: 'create', id: uuidv7(), initial: emptyForm(day) })
    setOpen(true)
  }
  const openEdit = (item: ItemView) => {
    setSheet({ mode: 'edit', item, initial: formFromItem(item) })
    setOpen(true)
  }

  const save = async (values: ItemFormValues) => {
    if (!sheet) return
    if (sheet.mode === 'create') {
      await create.mutateAsync({ id: sheet.id, ...fieldsFromForm(values) })
      return
    }
    const patch = changedItemFields(sheet.initial, values)
    if (Object.keys(patch).length === 0) return
    await update.mutateAsync({ itemId: sheet.item.id, patch })
  }

  const saveAsNew = async (values: ItemFormValues) => {
    await create.mutateAsync({ id: uuidv7(), ...fieldsFromForm(values) })
    toast('Saved as a new item')
  }

  const deleteItem = (item: ItemView) => {
    setOpen(false)
    del.mutate(item.id, {
      onSuccess: () => {
        // A contact linked to the item is now unlinked (spec 0009, AC-12).
        reloadContacts(queryClient, trip.id)
        toast('Item deleted', {
          duration: UNDO_MS,
          action: {
            label: 'Undo',
            onClick: () => create.mutate(restoreInput(item), { onError: (e) => toast(errorText(e)) }),
          },
        })
      },
      onError: (e) => toast(errorText(e)),
    })
  }

  /** The editor that opens inside an item's own row (Plan). Today still edits in the sheet. */
  const renderEditor = (item: ItemView, close: () => void, focus: 'title' | 'place' | 'time' = 'title') => (
    <InlineItemEditor
      item={item}
      focus={focus}
      tripId={trip.id}
      days={days}
      onClose={close}
      photos={<AttachedPhotos trip={trip} link={{ itemId: item.id }} day={item.startDay} onNavigate={close} />}
    />
  )

  const element = sheet && (
    <ItemSheet
      open={open}
      onOpenChange={setOpen}
      mode={sheet.mode}
      initial={sheet.initial}
      days={days}
      onSave={save}
      onSaveAsNew={saveAsNew}
      onDelete={sheet.mode === 'edit' ? () => deleteItem(sheet.item) : undefined}
      photos={
        sheet.mode === 'edit' ? (
          <AttachedPhotos
            trip={trip}
            link={{ itemId: sheet.item.id }}
            day={sheet.item.startDay}
            onNavigate={() => setOpen(false)}
          />
        ) : undefined
      }
    />
  )

  return { openCreate, openEdit, deleteItem, renderEditor, element }
}
