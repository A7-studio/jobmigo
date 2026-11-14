import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/research/contacts/')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleContactAdd } = await import('#/server/jobs/http')
        return handleContactAdd(request, params.id)
      },
    },
  },
})
