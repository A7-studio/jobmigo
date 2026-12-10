import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/outreach-summary')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleOutreachSummary } = await import('#/server/admin/http')
        return handleOutreachSummary(request)
      },
    },
  },
})
