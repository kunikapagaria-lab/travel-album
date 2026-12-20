import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import {
  Bell,
  BellOff,
  Download,
  type LucideIcon,
  ImageMinus,
  ImagePlus,
  LogOut,
  Settings,
  Share2,
  SlidersHorizontal,
  Trash2,
  UserRound,
} from 'lucide-react'
import * as React from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DeleteTripDialog } from '@/components/delete-trip-dialog'
import { useInstallAction } from '@/components/install-card'
import { ReminderSettingsSheet } from '@/components/reminder-settings-sheet'
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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
import { useTripMute } from '@/lib/trip-mute'
import { removeAllForUser } from '@/lib/album'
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
import { useOnline } from '@/lib/hooks'
import { forgetTrip, tripQuery, useDeleteTrip } from '@/lib/trips'
import { cn } from '@/lib/utils'

const OFFLINE_SIGN_OUT = 'Connect to the internet to sign out.'

/**
 * The avatar button and its menu (spec 0004, AC-10): who is signed in, Settings and
 * sign out. Settings holds your
 * opening screen background (spec 0008, AC-5: kept on this device only), Reminders,
 * and "Install app" whenever not running as the installed app (spec 0011, AC-2).
 * From 1024px the sidebar holds the one copy; the header copy hides when the
 * sidebar shows (spec 0018, AC-15).
 */
export const AccountMenu = React.memo(function AccountMenu({
  placement = 'header',
  glass = false,
  glassTrigger = false,
}: {
  placement?: 'header' | 'sidebar'
  glass?: boolean
  /** Also draws the round button itself as glass (Trips). */
  glassTrigger?: boolean
}) {
  const { data } = useQuery(sessionQuery)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  // Inside a trip the menu also reaches that trip's settings and its reminder mute.
  const { tripId } = useParams({ strict: false })
  const mute = useTripMute(tripId ?? '')
  // Only the owner shares the itinerary (spec 0024, AC-7). The trip is already saved when you are inside it.
  const trip = useQuery({ ...tripQuery(tripId ?? ''), enabled: !!tripId })
  const isOwner = trip.data?.myRole === 'owner'
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const online = useOnline()
  const delTrip = useDeleteTrip(tripId ?? '')
  const [remindersOpen, setRemindersOpen] = React.useState(false)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [removeAllOpen, setRemoveAllOpen] = React.useState(false)
  // After an item that leaves the screen, don't hand focus back to the button: its ring would linger on the next screen.
  const leaving = React.useRef(false)
  const go = (to: () => Promise<unknown>) => {
    leaving.current = true
    void to()
  }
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
          {placement === 'sidebar' ? (
            <Button
              type="button"
              variant="ghost"
              className="h-12 w-full justify-start gap-3 px-2"
              aria-label={`Account: ${user.name}`}
            >
              <Avatar className="size-9">
                {user.image && <AvatarImage src={user.image} alt="" />}
                <AvatarFallback>
                  <UserRound className="size-5" strokeWidth={1.5} aria-hidden />
                </AvatarFallback>
              </Avatar>
              <span className="truncate text-body font-medium">{user.name}</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Account: ${user.name}`}
              className={cn(
                'group-data-[sidebar=on]/app:lg:hidden',
                glassTrigger && 'border border-on-cover/25 bg-scrim/65 text-on-cover shadow-float hover:bg-scrim/80',
              )}
            >
              <Avatar className="size-9">
                {user.image && <AvatarImage src={user.image} alt="" />}
                <AvatarFallback>
                  <UserRound className="size-5" strokeWidth={1.5} aria-hidden />
                </AvatarFallback>
              </Avatar>
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          onCloseAutoFocus={(e) => {
            if (leaving.current) e.preventDefault()
            leaving.current = false
          }}
          align={placement === 'sidebar' ? 'start' : 'end'}
          side={placement === 'sidebar' ? 'top' : 'bottom'}
          className={cn(
            'min-w-64',
            // On a photo (the home page): a see through glass panel, like the round buttons.
            glass &&
              'on-cover border-on-cover/20 bg-scrim/90 text-on-cover [&_[data-slot=dropdown-menu-separator]]:bg-on-cover/15 [&_[role=menuitem]:focus]:bg-on-cover/15 [&_[role=menuitem][data-highlighted]]:bg-on-cover/15 [&_.text-muted-foreground]:text-on-cover/70',
          )}
        >
          <DropdownMenuLabel className="flex flex-col gap-0.5 normal-case">
            {/* No colour of its own: it takes the panel's, so it reads on the glass panel too. */}
            <span className="text-body font-semibold tracking-normal">{user.name}</span>
            <span className="text-body-sm tracking-normal break-all text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {tripId && (
            <DropdownMenuItem
              onSelect={() => go(() => navigate({ to: '/trips/$tripId/settings', params: { tripId } }))}
            >
              <SlidersHorizontal aria-hidden />
              Trip settings
            </DropdownMenuItem>
          )}
          {tripId && isOwner && (
            <DropdownMenuItem onSelect={() => go(() => navigate({ to: '/trips/$tripId/share', params: { tripId } }))}>
              <Share2 aria-hidden />
              Share itinerary
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
            <Settings aria-hidden />
            Settings
          </DropdownMenuItem>
          {tripId && isOwner && (
            // Red text on every surface, so it reads on the glass panel too. Needs a connection, like before.
            <DropdownMenuItem
              variant="destructive"
              disabled={!online}
              onSelect={() => setDeleteOpen(true)}
              className="text-destructive focus:text-destructive data-highlighted:text-destructive"
            >
              <Trash2 aria-hidden />
              Delete trip
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={askSignOut}>
            <LogOut aria-hidden />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        {/* A centred glass panel on every screen size, like the account menu. */}
        <DialogContent aria-describedby={undefined} className="max-w-110">
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>
          <DialogBody className="pt-2 pb-6">
            <ul className="flex flex-col">
              <SettingRow
                icon={ImagePlus}
                label="Opening background"
                onClick={() => {
                  setSettingsOpen(false)
                  pickBackground()
                }}
              />
              {background && (
                <SettingRow
                  icon={ImageMinus}
                  label="Use the default background"
                  onClick={() => {
                    void removeOpeningBackground(user.id)
                      .then(() => toast('Back to the default background'))
                      .catch(() => undefined)
                  }}
                />
              )}
              {tripId && (
                <SettingRow
                  icon={mute.muted ? Bell : BellOff}
                  label={mute.muted ? 'Unmute reminders for this trip' : 'Mute reminders for this trip'}
                  onClick={() => {
                    setSettingsOpen(false)
                    void mute.toggle()
                  }}
                />
              )}
              <SettingRow
                icon={Bell}
                label="Reminders"
                onClick={() => {
                  setSettingsOpen(false)
                  setRemindersOpen(true)
                }}
              />
              <SettingRow
                icon={Trash2}
                label="Remove all my photos from this device"
                onClick={() => {
                  setSettingsOpen(false)
                  setRemoveAllOpen(true)
                }}
              />
              {!installed && (
                <SettingRow
                  icon={Download}
                  label="Install app"
                  onClick={() => {
                    setSettingsOpen(false)
                    startInstall()
                  }}
                />
              )}
            </ul>
          </DialogBody>
        </DialogContent>
      </Dialog>
      {picker}
      {installGuide}
      {tripId && trip.data && (
        <DeleteTripDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          tripName={trip.data.name}
          onDelete={async () => {
            await delTrip.mutateAsync()
            setDeleteOpen(false)
            await navigate({ to: '/trips', replace: true })
            forgetTrip(queryClient, tripId)
            toast('Trip deleted')
          }}
        />
      )}
      <ReminderSettingsSheet open={remindersOpen} onOpenChange={setRemindersOpen} />
      <ConfirmDialog
        open={removeAllOpen}
        onOpenChange={setRemoveAllOpen}
        title="Remove all your photos from this device?"
        body="Every photo and album you keep here is removed from this device, including albums of trips that are gone. Photos already backed up stay in your account. Photos still waiting to upload are lost."
        confirmLabel="Remove everything"
        destructive
        onConfirm={() => {
          setRemoveAllOpen(false)
          void removeAllForUser(user.id).then(
            () => toast('Photos removed from this device'),
            (e) => toast(e instanceof DeviceStorageError ? e.message : DEVICE_SAVE_FAILED),
          )
        }}
      />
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
})

/** One plain line in Settings: an icon and a label, nothing else. */
function SettingRow({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="press flex min-h-12 w-full items-center gap-4 rounded-lg px-2 text-left text-body hover:bg-on-cover/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Icon className="size-5 shrink-0 text-on-cover/80" strokeWidth={1.5} aria-hidden />
        {label}
      </button>
    </li>
  )
}

function signOutBody(waiting: number): string {
  const base =
    'Your trips stay in your account. Photos on this phone stay here too, and come back when you sign in again.'
  if (waiting === 0) return base
  const changes = waiting === 1 ? "1 change hasn't" : `${waiting} changes haven't`
  return `${changes} reached the server yet and will be lost. ${base}`
}
