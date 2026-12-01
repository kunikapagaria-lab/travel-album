import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/** Our type scale utilities (src/index.css). Registered so `text-title` and `text-foreground` don't cancel out. */
const TYPE_STYLES = [
  'display-xl',
  'display',
  'display-sm',
  'title',
  'heading',
  'body',
  'body-sm',
  'label',
  'data',
  'data-xl',
] as const

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...TYPE_STYLES] }],
    },
  },
})

/** Merges Tailwind class names, letting later classes win (the shadcn/ui helper). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
