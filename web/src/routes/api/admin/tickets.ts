import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/tickets')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleStaffTickets } = await import('#/server/support')
        return handleStaffTickets(request)
      },
      POST: async ({ request }) => {
        const { handleStaffReply } = await import('#/server/support')
        return handleStaffReply(request)
      },
    },
  },
})
