import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'

type ThemeToggleProps = {
  /** `cream` sits on a cover (welcome screen, trip hero). */
  variant?: 'default' | 'cream'
  className?: string
}

/**
 * Flips light and dark and remembers the choice on this device. It does not
 * offer "follow device"; that lives in the profile menu (#5) and on /dev/ui.
 */
export function ThemeToggle({ variant = 'default', className }: ThemeToggleProps) {
  const { resolved, toggle } = useTheme()
  const toDark = resolved === 'light'
  const Icon = toDark ? Moon : Sun
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      onClick={toggle}
      aria-label={toDark ? 'Switch to dark theme' : 'Switch to light theme'}
      className={cn(variant === 'cream' && 'bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50', className)}
    >
      <Icon strokeWidth={1.5} aria-hidden />
    </Button>
  )
}
