import { EllipsisVertical, Share, Smartphone, SquarePlus, X } from 'lucide-react'
import * as React from 'react'
import { IconCircle } from '@/components/icon-circle'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { dismissCard, promptInstall, useInstallCard } from '@/lib/install'
import type { InstallPath } from '@/lib/install-rules'

/**
 * Starts the install the way this browser allows (spec 0011, AC-1, AC-2):
 * the browser's own dialog, or the iPhone and iPad guide in a sheet.
 * Returns the action and the sheet element to render beside the opener.
 */
export function useInstallAction(path: InstallPath | null): [() => void, React.ReactNode] {
  const [guide, setGuide] = React.useState<'guide' | 'menu' | null>(null)
  const start = React.useCallback(() => {
    if (path === 'native') void promptInstall()
    else if (path === 'guide' || path === 'menu') setGuide(path)
  }, [path])
  return [
    start,
    <InstallGuide
      key="install-guide"
      kind={guide ?? 'guide'}
      open={guide !== null}
      onOpenChange={(open) => !open && setGuide(null)}
    />,
  ]
}

/**
 * Safari has no install button, so the sheet shows the two taps instead (`guide`).
 * Other browsers that have not offered a dialog install from their own menu (`menu`).
 */
function InstallGuide({
  kind,
  open,
  onOpenChange,
}: {
  kind: 'guide' | 'menu'
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={kind === 'guide' ? 'Add Trip Album to your Home Screen' : 'Install Trip Album'}
      description="It opens like an app and keeps your trips on the phone, even with no signal."
      footer={<Button onClick={() => onOpenChange(false)}>Got it</Button>}
    >
      <ol className="flex flex-col gap-4">
        {kind === 'guide' ? (
          <>
            <GuideStep n={1} icon={Share}>
              Tap <strong className="font-semibold">Share</strong> in the browser bar.
            </GuideStep>
            <GuideStep n={2} icon={SquarePlus}>
              Scroll down and tap <strong className="font-semibold">Add to Home Screen</strong>.
            </GuideStep>
          </>
        ) : (
          <>
            <GuideStep n={1} icon={EllipsisVertical}>
              Open your browser&rsquo;s <strong className="font-semibold">menu</strong> (⋮ or ⋯), or look for an
              install icon at the end of the address bar.
            </GuideStep>
            <GuideStep n={2} icon={SquarePlus}>
              Choose <strong className="font-semibold">Install app</strong> or{' '}
              <strong className="font-semibold">Add to Home screen</strong>.
            </GuideStep>
          </>
        )}
      </ol>
    </ResponsiveSheet>
  )
}

function GuideStep({ n, icon, children }: { n: number; icon: typeof Share; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <IconCircle icon={icon} />
      <p className="text-body">
        <span className="sr-only">Step {n}: </span>
        {children}
      </p>
    </li>
  )
}

/**
 * The install nudge on the trips home (AC-1). Hidden inside the installed app,
 * on browsers with no install path, and for 30 days after you dismiss it.
 */
export function InstallCard() {
  const path = useInstallCard()
  const [start, guide] = useInstallAction(path)
  if (!path) return guide

  return (
    <>
      <Card role="region" aria-labelledby="install-card-title" className="relative flex-row items-center gap-4 pr-12">
        <IconCircle icon={Smartphone} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <CardTitle id="install-card-title">Put Trip Album on your phone</CardTitle>
          <CardDescription>Open it from your home screen, and keep your trips with no signal.</CardDescription>
          <div className="pt-2">
            <Button onClick={start}>{path === 'native' ? 'Install app' : 'Show me how'}</Button>
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Hide for 30 days"
          className="absolute top-2 right-2"
          onClick={() => dismissCard()}
        >
          <X aria-hidden />
        </Button>
      </Card>
      {guide}
    </>
  )
}
