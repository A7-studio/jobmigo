import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/tracks/$id/picks/$jobId')({
  server: {
    handlers: {
      PUT: async ({ request, params }) => {
        const { handlePick } = await import('#/server/tracks/http')
        return handlePick(request, params.id, params.jobId, true)
      },
      DELETE: async ({ request, params }) => {
        const { handlePick } = await import('#/server/tracks/http')
        return handlePick(request, params.id, params.jobId, false)
      },
    },
  },
})
