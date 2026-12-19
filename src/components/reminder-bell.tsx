import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Bell, BellRing } from 'lucide-react'
import * as React from 'react'
import { ResponsiveSheet } from '@/components/responsive-sheet'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/sonner'
import { markRemindersRead } from '@/lib/reminder-data'
import { groupByTrip, manyText, planToasts } from '@/lib/reminder-rules'
import { setReminderSheetOpen, takeSuppressed, toastedKeys, useReminders, useReminderSheetOpen } from '@/lib/reminders'
import { cn } from '@/lib/utils'
import { reminderTarget, type Reminder } from '../../shared/reminders'
import { formatTimeIst } from '../../shared/time'

/** The text a toast shows for one reminder. */
function toastText(r: Reminder): string {
  return r.type === 'beforeItem' ? `${r.title} · ${r.body}` : r.body
}

/**
 * The bell beside your avatar (spec 0012, AC-6). Its badge counts unread due
 * reminders across all your trips; tapping it opens the list. Shows nothing
 * when nobody is signed in.
 */
export function ReminderBell({ onCover = false, className }: { onCover?: boolean; className?: string }) {
  const { userId, unread } = useReminders()
  if (!userId) return null
  const count = unread.length
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={count > 0 ? `Reminders, ${count} unread` : 'Reminders'}
      onClick={() => setReminderSheetOpen(true)}
      className={cn('relative', onCover && 'bg-scrim/30 text-on-cover backdrop-blur-sm hover:bg-scrim/50', className)}
    >
      {count > 0 ? <BellRing strokeWidth={1.5} aria-hidden /> : <Bell strokeWidth={1.5} aria-hidden />}
      {count > 0 && (
        <span
          aria-hidden
          className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[0.6875rem] leading-5 font-semibold text-primary-foreground"
        >
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Button>
  )
}

/**
 * Mounted once at the root: the reminder list sheet, and the toasts (AC-7).
 * When the app opens, returns to the screen, or the 30 second tick finds
 * unread due reminders not yet toasted, one shows its own text and two or
 * more show one "N reminders" toast with a View button. A key is never
 * toasted twice in one page load. No permission prompt is ever shown.
 */
export function ReminderEffects() {
  const { userId, reminders, unread } = useReminders()
  const open = useReminderSheetOpen()
  const qc = useQueryClient()
  const navigate = useNavigate()

  // Reminders only change what the toast says when the set of unread keys changes.
  const unreadKeys = unread.map((r) => r.key).join('|')
  React.useEffect(() => {
    if (!userId) return
    const { plan, toastedNow } = planToasts(unread, toastedKeys, takeSuppressed())
    for (const k of toastedNow) toastedKeys.add(k)
    if (plan.kind === 'one') toast(toastText(plan.reminder), { duration: 8000 })
    else if (plan.kind === 'many') {
      toast(manyText(plan.count), {
        duration: 8000,
        action: { label: 'View', onClick: () => setReminderSheetOpen(true) },
      })
    }
    // `unread` is the same list that `unreadKeys` names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, unreadKeys])

  const openReminder = (r: Reminder) => {
    markRemindersRead(qc, [r])
    setReminderSheetOpen(false)
    void navigate(reminderTarget(r) as never)
  }

  if (!userId) return null
  const groups = groupByTrip(reminders)
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={setReminderSheetOpen}
      title="Reminders"
      description={reminders.length === 0 ? undefined : 'Tap one to open it.'}
      footer={
        unread.length > 0 ? (
          <Button variant="secondary" onClick={() => markRemindersRead(qc, unread)}>
            Mark all read
          </Button>
        ) : undefined
      }
    >
      {groups.length === 0 ? (
        <p className="py-6 text-center text-body text-muted-foreground">No reminders right now.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.tripId} aria-label={g.tripName} className="flex flex-col gap-2">
              <h3 className="px-1 text-label text-muted-foreground">{g.tripName}</h3>
              <ul className="flex flex-col overflow-hidden rounded-xl bg-card shadow-card">
                {g.reminders.map((r) => (
                  <li key={r.key} className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openReminder(r)}
                      className="press flex min-h-14 w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted/60"
                    >
                      <span
                        aria-hidden
                        className={cn('mt-2 size-2 shrink-0 rounded-full', r.read ? 'bg-transparent' : 'bg-primary')}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn('text-body', r.read ? 'font-normal' : 'font-semibold')}>
                          {r.read ? null : <span className="sr-only">Unread. </span>}
                          {r.title}
                        </span>
                        <span className="text-body-sm text-muted-foreground">{r.body}</span>
                      </span>
                      <span className="shrink-0 pt-0.5 text-body-sm text-muted-foreground">
                        {formatTimeIst(r.dueAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </ResponsiveSheet>
  )
}
