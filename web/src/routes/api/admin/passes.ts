import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/passes')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePassLookup } = await import('#/server/admin/passes')
        return handlePassLookup(request)
      },
      POST: async ({ request }) => {
        const { handlePassGrant } = await import('#/server/admin/passes')
        return handlePassGrant(request)
      },
    },
  },
})
