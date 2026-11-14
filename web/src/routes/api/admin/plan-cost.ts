import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/plan-cost')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePlanCost } = await import('#/server/admin/http')
        return handlePlanCost(request)
      },
    },
  },
})
