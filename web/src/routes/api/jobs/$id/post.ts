import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/post')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleJobPost } = await import('#/server/jobs/http')
        return handleJobPost(request, params.id)
      },
    },
  },
})
