import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/search-budget')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleSearchBudget } = await import('#/server/admin/http')
        return handleSearchBudget(request)
      },
    },
  },
})
