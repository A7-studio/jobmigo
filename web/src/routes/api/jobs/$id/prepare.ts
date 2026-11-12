import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/prepare')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleJobPrepare } = await import('#/server/jobs/http')
        return handleJobPrepare(request, params.id)
      },
    },
  },
})
