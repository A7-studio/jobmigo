import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/usage')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleUsage } = await import('#/server/extension/http')
        return handleUsage(request)
      },
    },
  },
})
