import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/discovery/matches/$id')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const { handleMatchDecide } = await import('#/server/discovery/http')
        return handleMatchDecide(request, params.id)
      },
    },
  },
})
