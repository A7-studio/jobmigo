import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/research/brief')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleResearchBrief } = await import('#/server/jobs/http')
        return handleResearchBrief(request, params.id)
      },
    },
  },
})
