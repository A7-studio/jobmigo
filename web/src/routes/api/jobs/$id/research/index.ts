import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/research/')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleResearch } = await import('#/server/jobs/http')
        return handleResearch(request, params.id)
      },
    },
  },
})
