import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/apply-link')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleApplyLink } = await import('#/server/extension/http')
        return handleApplyLink(request)
      },
    },
  },
})
