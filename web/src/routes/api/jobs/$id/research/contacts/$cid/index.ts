import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/jobs/$id/research/contacts/$cid/')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const { handleContact } = await import('#/server/jobs/http')
        return handleContact(request, params.id, params.cid)
      },
      DELETE: async ({ request, params }) => {
        const { handleContact } = await import('#/server/jobs/http')
        return handleContact(request, params.id, params.cid)
      },
    },
  },
})
