import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/admin/promos')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePromoList } = await import('#/server/admin/promos')
        return handlePromoList(request)
      },
      POST: async ({ request }) => {
        const { handlePromoCreate } = await import('#/server/admin/promos')
        return handlePromoCreate(request)
      },
      PATCH: async ({ request }) => {
        const { handlePromoToggle } = await import('#/server/admin/promos')
        return handlePromoToggle(request)
      },
    },
  },
})
