import { Link } from '@tanstack/react-router'
import * as React from 'react'
import { Hero } from '@/components/hero'
import type { AuthSearch } from '@/lib/session'
import { useForceDarkChrome } from '@/lib/theme'

type AuthLayoutProps = {
  /** The serif title, the page's h1. */
  title: React.ReactNode
  /** Small uppercase line under the title. */
  line?: React.ReactNode
  /** Kept on the wordmark link back to the opening screen. */
  search: AuthSearch
  children: React.ReactNode
}

/**
 * Sign in and sign up (spec 0004, AC-13): the dusk cover across the top with the
 * wordmark and a serif title, then the form on the dark page below. Always dark,
 * like /welcome, whatever the theme.
 */
export function AuthLayout({ title, line, search, children }: AuthLayoutProps) {
  useForceDarkChrome()
  return (
    <div className="dark min-h-dvh bg-background text-foreground">
      <Hero
        cover="dusk"
        tint
        className="min-h-[30dvh] pb-8"
        wordmark={
          <Link to="/" search={search} className="inline-flex min-h-11 items-center rounded-sm">
            Trip Album
          </Link>
        }
        headline={title}
        line={line}
      />
      <main
        id="main"
        className="flex w-full max-w-md flex-col gap-6 px-gutter pt-8 pb-[calc(env(safe-area-inset-bottom)+2rem)]"
      >
        {children}
      </main>
    </div>
  )
}

/** A short line between the email form and Google. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-label text-muted-foreground" aria-hidden>
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

/** Form level message: an error (role alert) or a plain note. */
export function FormMessage({ tone = 'error', children }: { tone?: 'error' | 'note'; children: React.ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={
        tone === 'error'
          ? 'rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-body-sm text-foreground'
          : 'rounded-lg bg-muted px-4 py-3 text-body-sm text-foreground'
      }
    >
      {children}
    </div>
  )
}
