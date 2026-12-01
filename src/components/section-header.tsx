import * as React from 'react'
import { cn } from '@/lib/utils'

type SectionHeaderProps = {
  title: React.ReactNode
  /** Optional action on the right, usually a ghost Button. */
  action?: React.ReactNode
  /** Heading level for the title (defaults to h2). */
  as?: 'h2' | 'h3'
  id?: string
  className?: string
}

/** A small uppercase section label with an optional action. */
export function SectionHeader({ title, action, as: Heading = 'h2', id, className }: SectionHeaderProps) {
  return (
    <div className={cn('flex min-h-11 items-center justify-between gap-3', className)}>
      <Heading id={id} className="px-1 text-label text-muted-foreground">
        {title}
      </Heading>
      {action}
    </div>
  )
}
