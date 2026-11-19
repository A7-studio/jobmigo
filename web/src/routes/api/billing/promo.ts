import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/promo')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handlePromoCheck } = await import('#/server/billing/http')
        return handlePromoCheck(request)
      },
    },
  },
})
