import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/profile/details')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleDetails } = await import('#/server/profile/http')
        return handleDetails(request)
      },
      PUT: async ({ request }) => {
        const { handleDetailsPut } = await import('#/server/profile/http')
        return handleDetailsPut(request)
      },
    },
  },
})
