import { MutationCache, QueryClient, type Mutation } from '@tanstack/react-query'

/**
 * The app's only data cache (spec 0001). Offline (spec 0011): it is saved on
 * the phone (offline-cache.ts), and every change that may wait for a signal
 * is registered through offline-queue.ts, which also decides what happens
 * when a waiting change fails. That handler is injected here so this module
 * imports nothing from the app.
 */

type MutationErrorHandler = (error: unknown, mutation: Mutation<unknown, unknown, unknown, unknown>) => void

let onMutationError: MutationErrorHandler | null = null

export function setMutationErrorHandler(handler: MutationErrorHandler) {
  onMutationError = handler
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) =>
      onMutationError?.(error, mutation as Mutation<unknown, unknown, unknown, unknown>),
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
})
