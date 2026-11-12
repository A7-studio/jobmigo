import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/preparation')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleJobPreparation } = await import('#/server/jobs/http')
        return handleJobPreparation(request, params.id)
      },
    },
  },
})
