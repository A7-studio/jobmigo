import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/fills')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleFill } = await import('#/server/extension/http')
        return handleFill(request)
      },
    },
  },
})
