import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/preparations')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePreparations } = await import('#/server/jobs/http')
        return handlePreparations(request)
      },
    },
  },
})
