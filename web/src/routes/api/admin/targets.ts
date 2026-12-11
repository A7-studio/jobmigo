import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/targets')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleTargets } = await import('#/server/admin/http')
        return handleTargets(request)
      },
      PUT: async ({ request }) => {
        const { handleTargets } = await import('#/server/admin/http')
        return handleTargets(request)
      },
    },
  },
})
