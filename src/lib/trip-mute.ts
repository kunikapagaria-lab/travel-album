import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/components/ui/sonner'
import { useOnline } from '@/lib/hooks'
import { reminderSettingsQuery, setTripMuted } from '@/lib/reminder-data'
import { suppressToastsFor, useReminders } from '@/lib/reminders'
import { errorText, OFFLINE_SAVE } from '@/lib/trips'

/**
 * Mute or unmute this trip's reminders for you only (spec 0012, AC-11; used
 * by the trip menu, spec 0018, AC-8). Needs a connection.
 */
export function useTripMute(tripId: string): { muted: boolean; toggle: () => Promise<void> } {
  const queryClient = useQueryClient()
  const online = useOnline()
  const settings = useQuery(reminderSettingsQuery)
  const { reminders } = useReminders()
  const muted = settings.data?.mutedTripIds.includes(tripId) ?? false

  const toggle = async () => {
    if (!online) {
      toast(OFFLINE_SAVE)
      return
    }
    try {
      suppressToastsFor(reminders)
      await setTripMuted(queryClient, tripId, !muted)
      toast(muted ? 'Reminders are back on for this trip' : 'Reminders muted for this trip')
    } catch (e) {
      toast(errorText(e))
    }
  }
  return { muted, toggle }
}
