import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/extension/apply-queue')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleExtensionQueue } = await import('#/server/extension/http')
        return handleExtensionQueue(request)
      },
    },
  },
})
