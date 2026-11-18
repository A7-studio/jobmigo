import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/tokens/$id')({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        const { handleRevoke } = await import('#/server/extension/http')
        return handleRevoke(request, params.id)
      },
    },
  },
})
