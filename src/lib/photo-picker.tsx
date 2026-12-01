import * as React from 'react'

/**
 * Opens the phone's photo picker (gallery or camera) for one image and hands
 * back the file. Returns the opener and a hidden input to render once.
 */
export function usePhotoPicker(onPick: (file: File) => void): [open: () => void, input: React.ReactNode] {
  const ref = React.useRef<HTMLInputElement>(null)
  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0]
        // Clear it, so picking the same photo again still fires.
        e.target.value = ''
        if (file) onPick(file)
      }}
    />
  )
  return [() => ref.current?.click(), input]
}
