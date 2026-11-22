import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/orders')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleOrders } = await import('#/server/billing/http')
        return handleOrders(request)
      },
    },
  },
})
