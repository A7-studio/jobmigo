import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/account/export')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleAccountExport } = await import('#/server/account')
        return handleAccountExport(request)
      },
    },
  },
})
