import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/sent-messages')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleSentMessages } = await import('#/server/admin/http')
        return handleSentMessages(request)
      },
    },
  },
})
