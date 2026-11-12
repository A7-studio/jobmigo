import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleDiscovery } = await import('#/server/discovery/http')
        return handleDiscovery(request)
      },
    },
  },
})
