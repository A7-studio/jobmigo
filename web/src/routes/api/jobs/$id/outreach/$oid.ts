import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/outreach/$oid')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const { handleOutreach } = await import('#/server/jobs/http')
        return handleOutreach(request, params.id, params.oid)
      },
      DELETE: async ({ request, params }) => {
        const { handleOutreach } = await import('#/server/jobs/http')
        return handleOutreach(request, params.id, params.oid)
      },
    },
  },
})
