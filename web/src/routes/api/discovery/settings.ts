import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/settings')({
  server: {
    handlers: {
      PUT: async ({ request }) => {
        const { handleDiscoverySettings } =
          await import('#/server/discovery/http')
        return handleDiscoverySettings(request)
      },
    },
  },
})
