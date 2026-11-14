import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/usage')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleUsage } = await import('#/server/jobs/http')
        return handleUsage(request)
      },
    },
  },
})
