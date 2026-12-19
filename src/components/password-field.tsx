import { Eye, EyeOff } from 'lucide-react'
import * as React from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type PasswordInputProps = Omit<React.ComponentProps<'input'>, 'type'>

/** A password input with a show or hide button inside the pill (spec 0004, AC-13). Use inside a Field. */
export function PasswordInput({ className, ...props }: PasswordInputProps) {
  const [shown, setShown] = React.useState(false)
  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? 'text' : 'password'}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn('pr-14', className)}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        className="press absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground"
      >
        {shown ? (
          <EyeOff className="size-5" strokeWidth={1.5} aria-hidden />
        ) : (
          <Eye className="size-5" strokeWidth={1.5} aria-hidden />
        )}
      </button>
    </div>
  )
}
