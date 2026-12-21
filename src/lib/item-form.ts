import * as React from 'react'
import type { ItemFormValues } from '@/lib/plan'

/** The values, errors and setters of one item form. `set` also clears the error of the field it changes. */
export function useItemForm(initial: ItemFormValues) {
  const [values, setValues] = React.useState(initial)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const set = <K extends keyof ItemFormValues>(k: K, v: ItemFormValues[K]) => {
    setValues((old) => ({ ...old, [k]: v }))
    setErrors((old) => {
      if (!old[k] && !(k.startsWith('place') || k === 'mapsUrl')) return old
      const next = { ...old }
      delete next[k]
      if (k === 'placeName') delete next['place.name']
      if (k === 'mapsUrl') delete next['place.mapsUrl']
      return next
    })
  }
  const reset = (to: ItemFormValues) => {
    setValues(to)
    setErrors({})
  }
  return { values, setValues, errors, setErrors, set, reset }
}
