import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { converter, parse, wcagContrast } from 'culori'
import { Activity, ChevronRight, Ellipsis, Pencil, Plus, Share2, Trash2 } from 'lucide-react'
import * as React from 'react'
import { DestinationWheel, type WheelItem } from '@/components/destination-wheel'
import { GlassPanel } from '@/components/photo-backdrop'
import { PhotoCredit } from '@/components/photo-credit'
import { PhotoStack } from '@/components/photo-stack'
import { NewTripCard, TripPhotoCard } from '@/components/trip-photo-card'
import type { TripCard } from '../../shared/schema/trip-api'
import { AppShell } from '@/components/app-shell'
import { AvatarStack } from '@/components/avatar-stack'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Countdown } from '@/components/countdown'
import { Cover } from '@/components/cover'
import { CoverCard } from '@/components/cover-card'
import { CoverPicker } from '@/components/cover-picker'
import { DateField, TimeField } from '@/components/date-field'
import { EmptyState, ErrorState } from '@/components/empty-state'
import { Hero } from '@/components/hero'
import { IconCircle } from '@/components/icon-circle'
import { IconPicker } from '@/components/icon-picker'
import { ListGroup, ListRow } from '@/components/list-row'
import { PageHeader } from '@/components/page-header'
import { PillNav, type PillNavItem } from '@/components/pill-nav'
import { PublicMark } from '@/components/public-mark'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { SectionHeader } from '@/components/section-header'
import { TicketCard } from '@/components/ticket-card'
import { Timeline, TimelineRow } from '@/components/timeline-row'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Chip, ToggleChip } from '@/components/ui/chip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/sonner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { api } from '@/lib/api'
import { COVER_STYLES } from '@/lib/covers'
import { BOOKING_ICONS, CATEGORY_ICON_KEYS, CATEGORY_ICONS, CONTACT_ICONS, categoryIcon, NAV_ICONS } from '@/lib/icons'
import { type ThemePreference, useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { COVER_PRESETS, type CoverPreset } from '../../shared/schema/trip'

const TABS = ['plan', 'tickets', 'prep', 'money', 'album'] as const
type Tab = (typeof TABS)[number]

/**
 * The living component reference (spec 0003). Local only: production builds
 * show the not found page here (AC-13).
 */
export const Route = createFileRoute('/dev/ui')({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound()
  },
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab: TABS.includes(s.tab as Tab) ? (s.tab as Tab) : undefined,
  }),
  component: ShowcasePage,
})

const NAV_ITEMS: PillNavItem[] = [
  { label: 'Today', icon: NAV_ICONS.today, to: '/dev/ui', search: {}, activeOptions: { exact: true, includeSearch: true } },
  { label: 'Plan', icon: NAV_ICONS.plan, to: '/dev/ui', search: { tab: 'plan' }, activeOptions: { exact: true, includeSearch: true } },
  { label: 'Tickets', icon: NAV_ICONS.tickets, to: '/dev/ui', search: { tab: 'tickets' }, activeOptions: { exact: true, includeSearch: true } },
  { label: 'Prep', icon: NAV_ICONS.prep, to: '/dev/ui', search: { tab: 'prep' }, activeOptions: { exact: true, includeSearch: true } },
  { label: 'Money', icon: NAV_ICONS.money, to: '/dev/ui', search: { tab: 'money' }, activeOptions: { exact: true, includeSearch: true } },
  { label: 'Album', icon: NAV_ICONS.album, to: '/dev/ui', search: { tab: 'album' }, activeOptions: { exact: true, includeSearch: true } },
]

function ShowcasePage() {
  return (
    <AppShell
      header={
        <PageHeader
          eyebrow="Local only · spec 0003"
          display="Design system"
          title="Every token and component, in both themes"
          back={<Link to="/" />}
        />
      }
      nav={<PillNav items={NAV_ITEMS} label="Showcase" />}
    >
      <SystemSection />
      <ThemeSection />
      <TypeSection />
      <ColorSection />
      <RadiusSection />
      <ButtonSection />
      <FormSection />
      <ContainerSection />
      <OverlaySection />
      <StateSection />
      <CoverSection />
      <IconSection />
      <TravelSection />
      <HeroSection />
      <PhotoSection />
      <p className="text-body-sm text-muted-foreground">
        The pill bar below is the trip navigation demo: it moves between ?tab= values on this page. The last card above
        should scroll fully clear of it.
      </p>
    </AppShell>
  )
}

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-4', className)}>
      <SectionHeader id={id} title={title} />
      {children}
    </section>
  )
}

/* System check (moved from the old placeholder home, spec 0005) ---------- */

function SystemSection() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.health.$get()).json(),
    retry: false,
  })
  const status = health.isPending
    ? { text: 'Checking', variant: 'neutral' as const }
    : health.isError
      ? { text: 'Not reachable', variant: 'warning' as const }
      : health.data.db === 'up'
        ? { text: 'Connected', variant: 'success' as const }
        : { text: 'Database down', variant: 'warning' as const }
  return (
    <Section title="System check">
      <ListGroup>
        <ListRow
          icon={Activity}
          title="API and database"
          meta={health.data ? `Version ${health.data.version}` : undefined}
          trailing={<Chip variant={status.variant}>{status.text}</Chip>}
        />
      </ListGroup>
    </Section>
  )
}

/* Theme ----------------------------------------------------------------- */

function ThemeSection() {
  const { preference, resolved, setThemePreference } = useTheme()
  const name = React.useId()
  const options: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Follow device' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ]
  return (
    <Section title="Theme">
      <Card className="gap-4">
        <fieldset className="flex flex-col gap-3">
          <legend className="text-heading">Appearance</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <label key={o.value} className="press cursor-pointer py-1.5">
                <input
                  type="radio"
                  name={name}
                  value={o.value}
                  checked={preference === o.value}
                  onChange={() => setThemePreference(o.value)}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    'inline-flex h-9 items-center rounded-full border border-input px-4 text-body font-medium',
                    'peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground',
                    'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                  )}
                >
                  {o.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-body-sm text-muted-foreground">
          Preference <strong className="text-foreground">{preference}</strong>, showing{' '}
          <strong className="text-foreground">{resolved}</strong>. Saved on this device only.
        </p>
      </Card>
    </Section>
  )
}

/* Type ------------------------------------------------------------------ */

const TYPE_SAMPLES = [
  ['text-display-xl', 'Keep the story', 'Instrument Serif, 48 to 80px'],
  ['text-display', 'Day 3', 'Instrument Serif, 36 to 56px'],
  ['text-display-sm', 'No tickets yet', 'Instrument Serif, 28px'],
  ['text-title', 'Goa with the college gang', 'Inter 700, 24 to 28px'],
  ['text-heading', 'Fort Aguada sunset walk', 'Inter 600, 18px'],
  ['text-body', 'Meet at the hotel lobby, bring water and a hat.', 'Inter 400, 16px'],
  ['text-body-sm', 'Added by Asha · 2 hours ago', 'Inter 400, 14px, meta only'],
  ['text-label', 'Section label', 'Inter 500, 12px, uppercase'],
  ['text-data', '14:05 · Seat 12A', 'Inter 600, 20px, tabular'],
  ['text-data-xl', 'PNR 8Q2X0Z', 'Inter 600, 32px, tabular'],
] as const

function TypeSection() {
  return (
    <Section title="Type scale">
      <ListGroup>
        {TYPE_SAMPLES.map(([cls, sample, note]) => (
          <div key={cls} className="flex flex-col gap-1 px-4 py-4 sm:px-5">
            <span className={cls}>{sample}</span>
            <span className="text-body-sm text-muted-foreground">
              <code>{cls}</code> · {note}
            </span>
          </div>
        ))}
      </ListGroup>
    </Section>
  )
}

/* Color + contrast ------------------------------------------------------ */

type Pair = { fg: string; bg: string; min: number; note: string }

const PAIRS: Pair[] = [
  { fg: 'foreground', bg: 'background', min: 4.5, note: 'Body text' },
  { fg: 'foreground', bg: 'card', min: 4.5, note: 'Text on cards' },
  { fg: 'foreground', bg: 'popover', min: 4.5, note: 'Text in sheets' },
  { fg: 'foreground', bg: 'muted', min: 4.5, note: 'Text on chips' },
  { fg: 'muted-foreground', bg: 'background', min: 4.5, note: 'Secondary text' },
  { fg: 'muted-foreground', bg: 'card', min: 4.5, note: 'Secondary on cards' },
  { fg: 'muted-foreground', bg: 'popover', min: 4.5, note: 'Secondary in sheets' },
  { fg: 'muted-foreground', bg: 'muted', min: 4.5, note: 'Secondary on chips' },
  { fg: 'primary-foreground', bg: 'primary', min: 4.5, note: 'Primary button' },
  { fg: 'primary', bg: 'background', min: 4.5, note: 'Links' },
  { fg: 'primary', bg: 'card', min: 4.5, note: 'Links on cards' },
  { fg: 'cream-foreground', bg: 'cream', min: 4.5, note: 'Cream button' },
  { fg: 'destructive-foreground', bg: 'destructive', min: 4.5, note: 'Delete button' },
  { fg: 'destructive', bg: 'card', min: 4.5, note: 'Error text' },
  { fg: 'destructive', bg: 'popover', min: 4.5, note: 'Error text in sheets' },
  { fg: 'success-foreground', bg: 'success', min: 4.5, note: 'Success chip' },
  { fg: 'warning-foreground', bg: 'warning', min: 4.5, note: 'Warning chip' },
  { fg: 'input', bg: 'background', min: 3, note: 'Control outline' },
  { fg: 'input', bg: 'card', min: 3, note: 'Control outline on cards' },
  { fg: 'input', bg: 'popover', min: 3, note: 'Control outline in sheets' },
  { fg: 'ring', bg: 'background', min: 3, note: 'Focus ring' },
  { fg: 'ring', bg: 'card', min: 3, note: 'Focus ring on cards' },
]

const toRgb = converter('rgb')

/** Blends a possibly transparent color over its (opaque) surface, then measures. */
function contrast(fg: string, bg: string): number | null {
  const b = toRgb(parse(bg))
  const f = toRgb(parse(fg))
  if (!b || !f) return null
  const a = f.alpha ?? 1
  const blended = { mode: 'rgb' as const, r: f.r * a + b.r * (1 - a), g: f.g * a + b.g * (1 - a), b: f.b * a + b.b * (1 - a) }
  return wcagContrast(blended, b)
}

/** Live token values. The theme class flips before React hears about it, so reading during render is current. */
function useTokenValues(names: readonly string[]): Record<string, string> {
  const { resolved } = useTheme()
  return React.useMemo(() => {
    void resolved // recompute when the theme flips
    const cs = getComputedStyle(document.documentElement)
    return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()]))
  }, [resolved, names])
}

const TOKENS = [
  'background',
  'foreground',
  'card',
  'popover',
  'muted',
  'muted-foreground',
  'border',
  'input',
  'primary',
  'primary-foreground',
  'ring',
  'cream',
  'cream-foreground',
  'destructive',
  'destructive-foreground',
  'success',
  'success-foreground',
  'warning',
  'warning-foreground',
] as const

function ColorSection() {
  const values = useTokenValues(TOKENS)
  return (
    <Section title="Color tokens and contrast">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
        {TOKENS.map((t) => (
          <Card key={t} padded={false} className="overflow-hidden">
            <div className="h-16 border-b" style={{ background: `var(--${t})` }} />
            <div className="flex flex-col gap-0.5 p-3">
              <code className="text-body-sm font-semibold">--{t}</code>
              <code className="truncate text-body-sm text-muted-foreground">{values[t]}</code>
            </div>
          </Card>
        ))}
      </div>
      <ListGroup>
        {PAIRS.map((p) => {
          const r = values[p.fg] && values[p.bg] ? contrast(values[p.fg], values[p.bg]) : null
          const pass = r !== null && r >= p.min
          return (
            <div key={`${p.fg}-${p.bg}`} className="flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-full border text-body font-semibold"
                style={{ background: `var(--${p.bg})`, color: `var(--${p.fg})` }}
              >
                Aa
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-medium">{p.note}</span>
                <code className="truncate text-body-sm text-muted-foreground">
                  {p.fg} on {p.bg} · needs {p.min}:1
                </code>
              </span>
              <Chip variant={pass ? 'success' : 'warning'}>{r === null ? '…' : `${r.toFixed(2)}:1 ${pass ? 'pass' : 'fail'}`}</Chip>
            </div>
          )
        })}
      </ListGroup>
    </Section>
  )
}

/* Radius ---------------------------------------------------------------- */

function RadiusSection() {
  const items = [
    ['rounded-xl', '24px · cards, sheets, dialogs'],
    ['rounded-lg', '20px · covers inside cards'],
    ['rounded-md', '16px · menus, tooltips, textarea'],
    ['rounded-sm', '12px · skeletons, tiles'],
    ['rounded-full', 'pill · buttons, inputs, chips, nav'],
  ] as const
  return (
    <Section title="Radius">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
        {items.map(([cls, note]) => (
          <div key={cls} className="flex flex-col gap-2">
            <div className={cn('h-20 border border-input bg-muted', cls)} />
            <code className="text-body-sm font-semibold">{cls}</code>
            <span className="text-body-sm text-muted-foreground">{note}</span>
          </div>
        ))}
      </div>
    </Section>
  )
}

/* Buttons --------------------------------------------------------------- */

const VARIANTS = ['primary', 'secondary', 'ghost', 'outline', 'destructive'] as const

function ButtonSection() {
  return (
    <Section title="Buttons">
      <Card className="gap-5">
        {VARIANTS.map((v) => (
          <div key={v} className="flex flex-col gap-2">
            <span className="text-label text-muted-foreground">{v}</span>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant={v}>Save trip</Button>
              <Button variant={v} size="lg">
                <Plus aria-hidden />
                Add item
              </Button>
              <Button variant={v} size="icon" aria-label="Edit">
                <Pencil strokeWidth={1.5} aria-hidden />
              </Button>
              <Button variant={v} disabled>
                Disabled
              </Button>
              <Button variant={v} loading>
                Saving
              </Button>
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-2">
          <span className="text-label text-muted-foreground">Forced states (primary): hover, keyboard focus, pressed</span>
          <div className="flex flex-wrap items-center gap-3">
            <Button className="bg-primary/90">Hover</Button>
            <Button className="outline-2 outline-offset-2 outline-ring">Focus</Button>
            <Button className="scale-[0.97]">Pressed</Button>
          </div>
        </div>
      </Card>
      <Cover cover="dusk" className="flex flex-wrap items-center gap-3 rounded-xl p-5">
        <span className="w-full text-label">Cream, on covers only</span>
        <Button variant="cream">See the trip</Button>
        <Button variant="cream" size="lg">
          Sign in
        </Button>
        <Button variant="cream" disabled>
          Disabled
        </Button>
        <Chip variant="cream">Live</Chip>
      </Cover>
    </Section>
  )
}

/* Forms ----------------------------------------------------------------- */

function FormSection() {
  const [day, setDay] = React.useState('2026-03-04')
  const [time, setTime] = React.useState('14:05')
  const [notify, setNotify] = React.useState(true)
  const [packed, setPacked] = React.useState(false)
  const [filter, setFilter] = React.useState(true)
  return (
    <Section title="Form controls">
      <Card className="grid gap-5 md:grid-cols-2">
        <Field label="Trip name" hint="Shown on the shared itinerary.">
          <Input placeholder="Goa with the college gang" />
        </Field>
        <Field label="Destination" error="Add at least one place.">
          <Input defaultValue="" placeholder="Panaji" />
        </Field>
        <Field label="Disabled">
          <Input disabled defaultValue="Can't change this" />
        </Field>
        <Field label="Category">
          <Select defaultValue="activity">
            <SelectTrigger>
              <SelectValue placeholder="Pick one" />
            </SelectTrigger>
            <SelectContent>
              {(['activity', 'meal', 'stay', 'transfer'] as const).map((k) => {
                const Icon = CATEGORY_ICONS[k]
                return (
                  <SelectItem key={k} value={k}>
                    <Icon strokeWidth={1.5} aria-hidden />
                    {k[0].toUpperCase() + k.slice(1)}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Day">
          <DateField value={day} onValueChange={setDay} />
        </Field>
        <Field label="Start time">
          <TimeField value={time} onValueChange={setTime} />
        </Field>
        <Field label="Notes" className="md:col-span-2">
          <Textarea placeholder="Gate code, who has the car keys, anything to remember." />
        </Field>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="notify">Remind me before it starts</Label>
          <Switch id="notify" checked={notify} onCheckedChange={setNotify} />
        </div>
        <div className="flex items-center gap-4">
          <Checkbox id="packed" checked={packed} onCheckedChange={(v) => setPacked(v === true)} />
          <Label htmlFor="packed">Passport packed</Label>
        </div>
        <div className="flex items-center justify-between gap-4 opacity-100">
          <Label htmlFor="disabled-switch">Disabled switch</Label>
          <Switch id="disabled-switch" disabled />
        </div>
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <Chip>Neutral</Chip>
          <Chip variant="success">Done</Chip>
          <Chip variant="warning">Leave soon</Chip>
          <ToggleChip selected={filter} onSelectedChange={setFilter}>
            Only mine
          </ToggleChip>
          <ToggleChip selected={!filter} onSelectedChange={(v) => setFilter(!v)}>
            Everyone
          </ToggleChip>
        </div>
      </Card>
    </Section>
  )
}

/* Containers ------------------------------------------------------------ */

function ContainerSection() {
  const [on, setOn] = React.useState(false)
  return (
    <Section title="Containers">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3 sm:gap-4">
        <Card>
          <CardTitle>Card</CardTitle>
          <CardDescription>24px corners. Lifts by lightness in dark, a soft shadow in light.</CardDescription>
        </Card>
        <Card asChild variant="interactive">
          <button type="button" onClick={() => toast('Card pressed')} className="text-left">
            <CardTitle>Interactive card</CardTitle>
            <CardDescription>The whole card is one button or link and shrinks a little when pressed.</CardDescription>
          </button>
        </Card>
      </div>
      <SectionHeader
        as="h3"
        title="List group"
        action={
          <Button variant="ghost" onClick={() => toast('Add pressed')}>
            <Plus aria-hidden />
            Add
          </Button>
        }
      />
      <ListGroup>
        <ListRow asChild icon={CONTACT_ICONS.driver} title="Ramesh (driver)" meta="+91 98765 43210" trailing={<ChevronRight className="size-5" aria-hidden />}>
          <button type="button" onClick={() => toast('Row pressed')} />
        </ListRow>
        <ListRow icon={CONTACT_ICONS.hotel} title="Casa Anjuna" meta="Check in 14:00" trailing={<Chip variant="success">Booked</Chip>} />
        <ListRow
          icon={CONTACT_ICONS.emergency}
          title="Share live location"
          meta="With the group, during the trip"
          trailing={<Switch checked={on} onCheckedChange={setOn} aria-label="Share live location" />}
        />
      </ListGroup>
    </Section>
  )
}

/* Overlays -------------------------------------------------------------- */

function OverlaySection() {
  const [sheet, setSheet] = React.useState(false)
  const [confirm, setConfirm] = React.useState(false)
  return (
    <Section title="Sheets, dialogs, menus and toasts">
      <Card className="flex-row flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setSheet(true)}>
          Open sheet
        </Button>
        <Button variant="secondary" onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden />
          Delete trip
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="icon" aria-label="More actions">
              <Ellipsis strokeWidth={1.5} aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Item</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => toast('Edit')}>
              <Pencil aria-hidden />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toast('Share')}>
              <Share2 aria-hidden />
              Share
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => toast('Delete')}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline">Hover or focus me</Button>
          </TooltipTrigger>
          <TooltipContent>Tooltips appear on hover and keyboard focus</TooltipContent>
        </Tooltip>
        <Button variant="outline" onClick={() => toast('Saved')}>
          Toast
        </Button>
        <Button
          variant="outline"
          onClick={() => toast('Item deleted', { action: { label: 'Undo', onClick: () => toast.success('Restored') } })}
        >
          Toast with Undo
        </Button>
        <Button variant="outline" onClick={() => toast.error('Could not save. Check your connection.')}>
          Error toast
        </Button>
      </Card>
      <ResponsiveSheet
        open={sheet}
        onOpenChange={setSheet}
        title="Add an item"
        description="A bottom sheet on phones, a dialog from 768px."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSheet(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setSheet(false)
                toast('Item added')
              }}
            >
              Add item
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Title">
            <Input placeholder="Sunset at Chapora Fort" />
          </Field>
          <Field label="Notes">
            <Textarea />
          </Field>
        </div>
      </ResponsiveSheet>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        destructive
        title="Delete this trip?"
        body="Everyone in the group loses the plan, tickets and contacts. Your own album stays on your phone."
        confirmLabel="Delete trip"
        onConfirm={() => toast('Trip deleted')}
      />
    </Section>
  )
}

/* States ---------------------------------------------------------------- */

function StateSection() {
  return (
    <Section title="Loading, empty and error">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3 sm:gap-4">
        <Card className="gap-4" aria-busy="true" aria-label="Loading">
          <Skeleton className="aspect-[4/3] w-full rounded-lg" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </Card>
        <Card>
          <EmptyState
            icon={NAV_ICONS.tickets}
            title="No tickets yet"
            description="Add a flight, train or hotel and it shows up here for the whole group."
            action={
              <Button>
                <Plus aria-hidden />
                Add a ticket
              </Button>
            }
          />
        </Card>
        <Card>
          <ErrorState message="We couldn't load this trip. Check your connection and try again." onRetry={() => toast('Retrying')} />
        </Card>
      </div>
      <Card className="flex-row flex-wrap items-center gap-3">
        <span className="text-body">Trip name</span>
        <PublicMark level="public" />
        <span className="text-body-sm text-muted-foreground">(public: shows the mark)</span>
        <PublicMark level="group" />
        <span className="text-body-sm text-muted-foreground">group: no mark</span>
      </Card>
    </Section>
  )
}

/* Covers ---------------------------------------------------------------- */

function CoverSection() {
  const [open, setOpen] = React.useState(false)
  const [cover, setCover] = React.useState<CoverPreset>('lagoon')
  return (
    <Section title="Covers">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3 sm:gap-4">
        {COVER_PRESETS.map((key) => (
          <CoverCard
            key={key}
            cover={key}
            title={COVER_STYLES[key].label}
            meta={`cover: ${key}`}
            badge={key === 'dusk' ? <Chip variant="cream">Default</Chip> : undefined}
            footer={
              <>
                <AvatarStack names={['Asha Rao', 'Vikram', 'Neha Shah']} />
                <span className="text-body-sm text-muted-foreground">4 to 9 Mar</span>
              </>
            }
          />
        ))}
        <CoverCard cover="unknown" title="Unknown key" meta="falls back to dusk" />
        <CoverCard cover={cover} title="Pick a cover" meta={`chosen: ${cover}`} link={<button type="button" onClick={() => setOpen(true)} />} />
      </div>
      <CoverPicker open={open} onOpenChange={setOpen} value={cover} onValueChange={setCover} />
    </Section>
  )
}

/* Icons ----------------------------------------------------------------- */

function IconMap({ title, map }: { title: string; map: Record<string, React.ComponentType<{ strokeWidth?: number }>> }) {
  return (
    <div className="flex flex-col gap-3">
      <span className="text-label text-muted-foreground">{title}</span>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
        {Object.entries(map).map(([key, Icon]) => (
          <div key={key} className="flex items-center gap-2">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-muted [&_svg]:size-5">
              <Icon strokeWidth={1.5} />
            </span>
            <code className="truncate text-body-sm">{key}</code>
          </div>
        ))}
      </div>
    </div>
  )
}

function IconSection() {
  const [open, setOpen] = React.useState(false)
  const [icon, setIcon] = React.useState<string>('beach')
  return (
    <Section title="Icons">
      <Card className="gap-6">
        <IconMap title="Categories (pickable)" map={CATEGORY_ICONS} />
        <IconMap title="Booking types" map={BOOKING_ICONS} />
        <IconMap title="Contact roles" map={CONTACT_ICONS} />
        <IconMap title="Trip navigation" map={NAV_ICONS} />
        <div className="flex flex-wrap items-center gap-3">
          <IconCircle icon={categoryIcon('zzz')} />
          <span className="text-body-sm text-muted-foreground">Unknown key "zzz" shows the fallback</span>
          <div className="flex-1" />
          <IconCircle icon={categoryIcon(icon)} />
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Pick an icon ({CATEGORY_ICON_KEYS.length})
          </Button>
        </div>
      </Card>
      <IconPicker open={open} onOpenChange={setOpen} value={icon} onValueChange={setIcon} />
    </Section>
  )
}

/* Travel pieces --------------------------------------------------------- */

function useSampleMoments() {
  const [moments] = React.useState(() => {
    const now = Date.now()
    const at = (mins: number) => new Date(now + mins * 60_000).toISOString()
    return { past: at(-95), soon: at(45), later: at(135), days: at(3 * 24 * 60 + 10), now: at(0), startedAgo: at(-20) }
  })
  return moments
}

function TravelSection() {
  const m = useSampleMoments()
  return (
    <Section title="Travel pieces">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader as="h3" title="Wed 4 Mar · Day 3" />
          <Timeline>
            <TimelineRow startAt={m.past} icon="meal" title="Breakfast at Artjuna" place="Anjuna" done />
            <TimelineRow
              startAt={m.soon}
              icon="beach"
              title="Swim at Ashwem"
              place="Ashwem Beach, Mandrem"
              meta="Added by Neha"
              publicLevel="public"
              trailing={
                <Button variant="ghost" size="icon" aria-label="Item actions">
                  <Ellipsis strokeWidth={1.5} aria-hidden />
                </Button>
              }
            />
            <TimelineRow startAt={m.later} icon="transfer" title="Taxi to Panaji" place="Pickup at the hotel gate" />
            <TimelineRow startAt={null} icon="zzz" title="Buy cashews" meta="Unknown icon key falls back" />
          </Timeline>
        </Card>
        <div className="flex flex-col gap-4">
          <TicketCard
            type="flight"
            title="IndiGo 6E 204"
            from="Delhi"
            to="Goa"
            reference="8Q2X0Z"
            day="2026-03-02"
            startAt="2026-03-02T03:15:00Z"
            fields={[
              { label: 'Seat', value: '12A' },
              { label: 'Gate', value: '34' },
              { label: 'Terminal', value: 'T2' },
              { label: 'Boarding', value: '08:15' },
            ]}
            attachment={
              <Button variant="secondary">
                <NAV_ICONS.tickets aria-hidden />
                Boarding pass
              </Button>
            }
          />
          <TicketCard type="hotel" title="Casa Anjuna" venue="Anjuna, North Goa" day="2026-03-02" fields={[{ label: 'Room', value: '204' }]} />
        </div>
      </div>
      <Card className="gap-3">
        <span className="text-label text-muted-foreground">Countdown (updates every 30s)</span>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4">
          <Countdown target={m.now} />
          <Countdown target={m.soon} />
          <Countdown target={m.later} />
          <Countdown target={m.days} />
          <Countdown target={m.startedAgo} />
          <Countdown target={m.past} />
        </div>
        <Countdown target={m.later} size="data-xl" />
        <span className="text-label text-muted-foreground">Avatar stack</span>
        <div className="flex flex-wrap items-center gap-6">
          <AvatarStack names={['Asha Rao', 'Vikram']} />
          <AvatarStack names={['Asha Rao', 'Vikram', 'Neha Shah', 'Kabir Singh', 'Meera', 'Arjun Das']} />
        </div>
      </Card>
    </Section>
  )
}

/* Hero ------------------------------------------------------------------ */

function HeroSection() {
  return (
    <Section title="Hero (trip header)">
      <div className="-mx-(--gutter)">
      <Hero
        as="h2"
        cover="lagoon"
        headline="Goa with the gang"
        line="4 to 9 March · Anjuna, Panaji"
        action={<Button variant="cream">See today</Button>}
      >
        <AvatarStack names={['Asha Rao', 'Vikram', 'Neha Shah', 'Kabir Singh', 'Meera']} surface="background" />
      </Hero>
      </div>
    </Section>
  )
}

/* Photo covers (spec 0008) --------------------------------------------- */

const DEMO_CARD: TripCard = {
  id: 'demo-trip',
  name: 'Kerala backwaters',
  destinations: ['Kerala, India'],
  startDay: '2026-12-11',
  endDay: '2026-12-29',
  cover: 'lagoon',
  coverPhoto: null,
  stage: 'planning',
  memberCount: 3,
  members: [
    { userId: 'a', name: 'Asha Rao', image: null },
    { userId: 'b', name: 'Ravi', image: null },
    { userId: 'c', name: 'Meera', image: null },
  ],
}

const DEMO_WHEEL: WheelItem[] = ['Goa', 'Himachal Pradesh', 'Karnataka', 'Kerala', 'Ladakh', 'Rajasthan', 'Sikkim'].map((n) => ({ key: n, label: n }))

function PhotoSection() {
  const [index, setIndex] = React.useState(0)
  const [centred, setCentred] = React.useState('')
  return (
    <Section title="Photo covers, carousel and wheel (spec 0008)">
      <p className="text-body-sm text-muted-foreground">
        Shown with the gradient fallback, as on a machine with no Unsplash key. Real photos fade in over the same layout.
      </p>
      <div className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
        <TripPhotoCard card={DEMO_CARD} transition={false} link={<button type="button" />} />
        <TripPhotoCard card={{ ...DEMO_CARD, name: 'Himachal', stage: 'completed', cover: 'mountain' }} shape="tile" transition={false} link={<button type="button" />} />
        <NewTripCard onClick={() => undefined} />
      </div>
      <PhotoStack photos={[]} status="offline" index={index} onIndexChange={setIndex} fallbackCover="dusk" />
      <Cover cover="dusk" className="dark relative h-96 overflow-hidden rounded-xl">
        <DestinationWheel
          items={DEMO_WHEEL}
          initialIndex={3}
          size="small"
          label="Demo wheel"
          onCenterChange={(i) => setCentred(DEMO_WHEEL[i]?.label ?? '')}
          onActivate={() => undefined}
          className="h-full"
        />
        <p className="absolute right-4 bottom-4 text-label">Centred: {centred}</p>
      </Cover>
      <Cover cover="ocean" className="flex min-h-64 items-end rounded-xl p-4">
        <GlassPanel className="w-full max-w-md">
          <p className="text-display-sm">Glass panel</p>
          <p className="text-body">Details over a photo: scrim, blur and a hairline edge.</p>
        </GlassPanel>
      </Cover>
      <div className="on-cover flex flex-wrap gap-3 rounded-xl bg-scrim p-4">
        <PhotoCredit credit={{ name: 'NEOM', profileUrl: 'https://unsplash.com/@neom', photoUrl: 'https://unsplash.com/' }} />
      </div>
    </Section>
  )
}
