import { useIsRestoring } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self hosted fonts, latin only (spec 0003). Inter has no latin only file; vite.config.ts
// keeps the other alphabets out of the precache.
import '@fontsource-variable/inter/wght.css'
import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import './index.css'
import './lib/theme'
import './lib/no-swipe-back'
// Catches the browser's one time install offer before React renders (spec 0011, AC-1).
import './lib/install'
import {
  adoptUser,
  clearSavedData,
  createDevicePersister,
  flushOnHide,
  keepSavedQueries,
  persistOptions,
} from './lib/offline-cache'
import { setFlushBeforeFiles } from './lib/offline-files'
import { markRestoredQueued } from './lib/offline-queue'
import { queryClient } from './lib/query'
// Every change that can wait for a signal registers itself on import, before the saved queue is restored.
import './lib/items'
import './lib/bookings'
import './lib/contacts'
import './lib/trips'
import './lib/reminder-data'
import { readLastUser, setSessionHooks } from './lib/session'
import { startFileOutbox } from './lib/file-outbox'
import { requestSync, startSyncLoop } from './lib/sync'
import { routeTree } from './routeTree.gen'

// Offline (spec 0011): the cache is saved on the phone for the last person the server confirmed.
const persister = createDevicePersister(() => readLastUser()?.id ?? null)
keepSavedQueries()
flushOnHide(persister)
// Trip data is written before any ticket file downloads (AC-19).
setFlushBeforeFiles(persister.flush)
setSessionHooks({
  onSignedOut: clearSavedData,
  // The server confirmed who you are: their own waiting changes send, then everything refreshes (AC-14).
  onUser: async (userId) => {
    await adoptUser(userId)
    requestSync()
  },
})
startSyncLoop()
startFileOutbox()

const router = createRouter({ routeTree, context: { queryClient }, defaultPreload: 'intent' })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

/** Route loaders read the cache, so the router waits until the saved cache is back (AC-3). */
function App() {
  const restoring = useIsRestoring()
  return restoring ? null : <RouterProvider router={router} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions(persister)}
      // Changes saved while offline send themselves once the cache is back (AC-7).
      onSuccess={() => {
        markRestoredQueued()
        void queryClient.resumePausedMutations()
        // The app opened: one sync for every trip (AC-14).
        requestSync()
      }}
    >
      <App />
    </PersistQueryClientProvider>
  </StrictMode>,
)
