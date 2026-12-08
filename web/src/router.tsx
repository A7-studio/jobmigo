import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { routeTree } from './routeTree.gen'
import { NotFound } from './components/RouteStatus'
import { showPlanGate } from './lib/plan-gate'

export function getRouter() {
  const queryClient = new QueryClient({
    // Any action a plan refuses opens the plan dialog, whatever screen it is on.
    mutationCache: new MutationCache({ onError: showPlanGate }),
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
  })

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
