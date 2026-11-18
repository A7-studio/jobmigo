import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/applied')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleApplied } = await import('#/server/extension/http')
        return handleApplied(request)
      },
    },
  },
})
