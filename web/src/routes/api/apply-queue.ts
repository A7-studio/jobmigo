import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/apply-queue')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleApplyQueue } = await import('#/server/apply-queue')
        return handleApplyQueue(request)
      },
    },
  },
})
