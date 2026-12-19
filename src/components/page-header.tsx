import { ChevronLeft } from 'lucide-react'
import * as React from 'react'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type PageHeaderProps = {
  /** The screen title, an h1 in the bold sans style. */
  title: React.ReactNode
  /** Optional serif display word above the title, the page subject ("Day 3", "Tickets"). */
  display?: React.ReactNode
  /** Optional small uppercase line above everything. */
  eyebrow?: React.ReactNode
  /** A link element to the parent screen, e.g. `<Link to="/" />`. Shown as a back button. */
  back?: React.ReactElement
  /** The Trips | Albums switch, between the controls and the title (spec 0018, AC-10). */
  switcher?: React.ReactNode
  /** Only `actions` in the top bar: no back, reload or theme buttons. */
  bare?: boolean
  /** Buttons on the right, before the theme toggle. */
  actions?: React.ReactNode
  /** `transparent` sits on a cover: white text, cream focus ring, darker control backs. */
  variant?: 'default' | 'transparent'
  className?: string
}

/** Top of a screen: back, actions, theme toggle, then the title block. Pads under the status bar. */
export function PageHeader({
  title,
  display,
  eyebrow,
  back,
  switcher,
  bare = false,
  actions,
  variant = 'default',
  className,
}: PageHeaderProps) {
  const onCover = variant === 'transparent'
  const controlClass = onCover ? 'bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50' : undefined
  return (
    <header
      className={cn(
        'flex flex-col gap-4 px-page pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-6',
        onCover && 'on-cover text-on-cover',
        className,
      )}
    >
      <div className={cn('-mx-1.5 flex min-h-11 items-center gap-2', bare && !actions && 'hidden')}>
        {back && !bare && (
          <Button asChild size="icon" variant="ghost" className={controlClass}>
            {React.cloneElement(
              back as React.ReactElement<{ 'aria-label'?: string; children?: React.ReactNode }>,
              { 'aria-label': 'Back' },
              <ChevronLeft strokeWidth={1.5} aria-hidden />,
            )}
          </Button>
        )}
        <div className="flex-1" />
        {actions}
        {!bare && <ThemeToggle variant={onCover ? 'cream' : 'default'} />}
      </div>
      {switcher}
      <div className="flex flex-col gap-2">
        {eyebrow && (
          <p className={cn('text-label', onCover ? 'text-on-cover/85' : 'text-muted-foreground')}>{eyebrow}</p>
        )}
        {display && <p className="text-display">{display}</p>}
        <h1 className="text-title text-balance">{title}</h1>
      </div>
    </header>
  )
}
