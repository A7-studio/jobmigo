import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/research/find')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleResearchFind } = await import('#/server/jobs/http')
        return handleResearchFind(request, params.id)
      },
    },
  },
})
