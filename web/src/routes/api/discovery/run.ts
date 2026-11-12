import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/run')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleDiscoveryRun } = await import('#/server/discovery/http')
        return handleDiscoveryRun(request)
      },
    },
  },
})
