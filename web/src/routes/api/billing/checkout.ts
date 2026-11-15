import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/checkout')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleCheckout } = await import('#/server/billing/http')
        return handleCheckout(request)
      },
    },
  },
})
