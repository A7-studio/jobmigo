import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute(
  '/api/jobs/$id/research/contacts/$cid/draft',
)({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleContactDraft } = await import('#/server/jobs/http')
        return handleContactDraft(request, params.id, params.cid)
      },
    },
  },
})
