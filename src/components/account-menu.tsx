import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Bell, Download, ImageMinus, ImagePlus, LogOut, MonitorSmartphone } from 'lucide-react'
import * as React from 'react'
import { initials } from '@/components/avatar-stack'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { useInstallAction } from '@/components/install-card'
import { ReminderSettingsSheet } from '@/components/reminder-settings-sheet'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from '@/components/ui/sonner'
import { authClient } from '@/lib/auth-client'
import {
  DEVICE_SAVE_FAILED,
  DeviceStorageError,
  removeOpeningBackground,
  saveOpeningBackground,
  useOpeningBackgroundUrl,
} from '@/lib/device-db'
import { usePhotoPicker } from '@/lib/photo-picker'
import { useInstallPath, useIsInstalled } from '@/lib/install'
import { clearEverything, waitingChangesCount } from '@/lib/offline-cache'
import { forgetUser, sessionQuery } from '@/lib/session'
import { setThemePreference, useTheme } from '@/lib/theme'

const OFFLINE_SIGN_OUT = 'Connect to the internet to sign out.'

/**
 * The avatar button and its menu (spec 0004, AC-10): who is signed in,
 * "Use device theme" when a theme was picked by hand, your opening screen
 * background (spec 0008, AC-5: kept on this device only), "Install app"
 * whenever not running as the installed app (spec 0011, AC-2), and sign out.
 */
export function AccountMenu() {
  const { data } = useQuery(sessionQuery)
  const { preference } = useTheme()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [remindersOpen, setRemindersOpen] = React.useState(false)
  const user = data?.user
  const background = useOpeningBackgroundUrl()
  // Always offered outside the installed app: with no browser dialog, it shows the menu steps.
  const installed = useIsInstalled()
  const installPath = useInstallPath() ?? 'menu'
  const [startInstall, installGuide] = useInstallAction(installed ? null : installPath)
  const [pickBackground, picker] = usePhotoPicker(async (file) => {
    if (!user) return
    try {
      await saveOpeningBackground(user.id, file)
      toast('Opening background set on this device')
    } catch (e) {
      toast(e instanceof DeviceStorageError ? e.message : DEVICE_SAVE_FAILED)
    }
  })
  if (!user) return null

  const askSignOut = () => {
    // The session cookie can only be cleared by the server.
    if (!navigator.onLine) {
      toast(OFFLINE_SIGN_OUT)
      return
    }
    setConfirmOpen(true)
  }

  const signOut = async () => {
    try {
      const { error } = await authClient.signOut()
      if (error) throw error
    } catch {
      toast(OFFLINE_SIGN_OUT)
      return
    }
    // Online data, saved offline data, waiting changes and the remembered person go;
    // on device photos stay (Dexie, keyed by user). Spec 0011, AC-5.
    forgetUser()
    await clearEverything().catch(() => queryClient.clear())
    await navigate({ to: '/', replace: true })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon" variant="ghost" aria-label={`Account: ${user.name}`}>
            <Avatar className="size-9">
              {user.image && <AvatarImage src={user.image} alt="" />}
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          <DropdownMenuLabel className="flex flex-col gap-0.5 normal-case">
            <span className="text-body font-semibold tracking-normal text-foreground">{user.name}</span>
            <span className="text-body-sm tracking-normal break-all text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {preference !== 'system' && (
            <DropdownMenuItem onSelect={() => setThemePreference('system')}>
              <MonitorSmartphone aria-hidden />
              Use device theme
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-label text-muted-foreground">Opening background</DropdownMenuLabel>
          <DropdownMenuItem onSelect={pickBackground}>
            <ImagePlus aria-hidden />
            Choose a photo
          </DropdownMenuItem>
          {background && (
            <DropdownMenuItem
              onSelect={() => {
                void removeOpeningBackground(user.id)
                  .then(() => toast('Back to the default background'))
                  .catch(() => undefined)
              }}
            >
              <ImageMinus aria-hidden />
              Use the default
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setRemindersOpen(true)}>
            <Bell aria-hidden />
            Reminders
          </DropdownMenuItem>
          {!installed && (
            <DropdownMenuItem onSelect={startInstall}>
              <Download aria-hidden />
              Install app
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={askSignOut}>
            <LogOut aria-hidden />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {picker}
      {installGuide}
      <ReminderSettingsSheet open={remindersOpen} onOpenChange={setRemindersOpen} />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Sign out?"
        body={signOutBody(confirmOpen ? waitingChangesCount() : 0)}
        confirmLabel="Sign out"
        onConfirm={() => void signOut()}
      />
    </>
  )
}

function signOutBody(waiting: number): string {
  const base = 'Your trips stay in your account. Photos on this phone stay here too, and come back when you sign in again.'
  if (waiting === 0) return base
  const changes = waiting === 1 ? "1 change hasn't" : `${waiting} changes haven't`
  return `${changes} reached the server yet and will be lost. ${base}`
}
