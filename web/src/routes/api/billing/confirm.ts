import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/confirm')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleConfirm } = await import('#/server/billing/http')
        return handleConfirm(request)
      },
    },
  },
})
