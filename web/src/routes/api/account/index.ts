import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/account/')({
  server: {
    handlers: {
      DELETE: async ({ request }) => {
        const { handleAccountDelete } = await import('#/server/account')
        return handleAccountDelete(request)
      },
    },
  },
})
