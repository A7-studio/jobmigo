import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/tokens/')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleTokens } = await import('#/server/extension/http')
        return handleTokens(request)
      },
    },
  },
})
