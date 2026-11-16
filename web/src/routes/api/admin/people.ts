import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/people')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePeopleSearch } = await import('#/server/admin/people')
        return handlePeopleSearch(request)
      },
    },
  },
})
