import { Link } from '@tanstack/react-router'
import { AlertCircle, Compass, type LucideIcon, RotateCw } from 'lucide-react'
import * as React from 'react'
import { IconCircle } from '@/components/icon-circle'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type EmptyStateProps = {
  icon: LucideIcon
  title: React.ReactNode
  description?: React.ReactNode
  /** One action, usually a Button. */
  action?: React.ReactNode
  /** Heading level of the title (h2 inside a page, h1 when it is the whole page). */
  as?: 'h1' | 'h2' | 'h3'
  className?: string
}

/** Nothing here yet: icon, serif title, one line, an optional action. */
export function EmptyState({ icon, title, description, action, as: Heading = 'h2', className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-4 px-4 py-12 text-center', className)}>
      <IconCircle icon={icon} size="xl" />
      <div className="flex max-w-sm flex-col gap-2">
        <Heading className="text-display-sm text-balance">{title}</Heading>
        {description && <p className="text-body text-muted-foreground text-pretty">{description}</p>}
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  )
}

type ErrorStateProps = {
  title?: React.ReactNode
  message: React.ReactNode
  onRetry?: () => void
  retrying?: boolean
  className?: string
}

/** Something failed: same layout as EmptyState, with a Retry button. Announced to screen readers. */
export function ErrorState({ title = 'Something went wrong', message, onRetry, retrying, className }: ErrorStateProps) {
  return (
    <div role="alert" className={className}>
      <EmptyState
        icon={AlertCircle}
        title={title}
        description={message}
        action={
          onRetry && (
            <Button variant="secondary" onClick={onRetry} loading={retrying}>
              <RotateCw aria-hidden />
              Retry
            </Button>
          )
        }
      />
    </div>
  )
}

/** The app's not found page (the root route's notFoundComponent). */
export function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-gutter">
      <EmptyState
        as="h1"
        icon={Compass}
        title="Nothing here"
        description="This page does not exist or has moved."
        action={
          <Button asChild>
            <Link to="/">Go home</Link>
          </Button>
        }
      />
    </main>
  )
}
