import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/orders')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleStuckOrders } = await import('#/server/admin/people')
        return handleStuckOrders(request)
      },
      POST: async ({ request }) => {
        const { handleRetryOrder } = await import('#/server/admin/people')
        return handleRetryOrder(request)
      },
    },
  },
})
