import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/browse')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleBrowse } = await import('#/server/discovery/http')
        return handleBrowse(request)
      },
    },
  },
})
