import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/components/ui/button'

/** Shows a small bar when a new version of the app is ready, and reloads on request. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div
      role="status"
      className="fixed bottom-[calc(var(--toast-offset)+4.5rem)] left-1/2 z-50 flex w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 items-center justify-between gap-3 rounded-full border bg-popover py-2 pr-2 pl-5 text-popover-foreground shadow-float"
    >
      <span className="text-body font-medium">A new version is ready.</span>
      <div className="flex gap-1">
        <Button variant="ghost" onClick={() => setNeedRefresh(false)}>
          Later
        </Button>
        <Button onClick={() => void updateServiceWorker(true)}>Reload</Button>
      </div>
    </div>
  )
}
