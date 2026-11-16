import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/support')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleMyTickets } = await import('#/server/support')
        return handleMyTickets(request)
      },
      POST: async ({ request }) => {
        const { handleSupportSend } = await import('#/server/support')
        return handleSupportSend(request)
      },
    },
  },
})
