import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/tracks/$id/research')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleResearch } = await import('#/server/tracks/http')
        return handleResearch(request, params.id)
      },
      POST: async ({ request, params }) => {
        const { handleResearchStart } = await import('#/server/tracks/http')
        return handleResearchStart(request, params.id)
      },
    },
  },
})
