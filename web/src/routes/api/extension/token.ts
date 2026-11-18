import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/token')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleExchange } = await import('#/server/extension/http')
        return handleExchange(request)
      },
    },
  },
})
