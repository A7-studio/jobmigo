import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/kits_/$kitId_/preview')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleJobKitPreview } = await import('#/server/jobs/http')
        return handleJobKitPreview(request, params.id, params.kitId)
      },
    },
  },
})
