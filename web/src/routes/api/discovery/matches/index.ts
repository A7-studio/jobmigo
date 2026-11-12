import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/matches/')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleMatches } = await import('#/server/discovery/http')
        return handleMatches(request)
      },
    },
  },
})
